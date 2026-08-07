// ====================================================================================
// Judge: run exactly one match and report the outcome.
//
// This is the only place that knows how to turn two bot files into a result.
// It owns the child processes and guarantees none of them outlive the match -
// a bot that hangs after placing its tanks would otherwise hold a match slot
// forever.
// ====================================================================================

"use strict";

const {spawn} = require("child_process");
const fs = require("fs");
const path = require("path");

const decoder = require("../../../../lib/replayDecoder");

const REPO_ROOT = path.resolve(__dirname, "../../../..");

// Keys the game server uses to tell the two players apart.
const KEY_TEAM_1 = 30;
const KEY_TEAM_2 = 11;

// A match is at most 150s of game time. Give it room for start-up and the
// replay write, then kill everything regardless.
const DEFAULT_TIMEOUT_MS = 180000;

// Every child of every running match. The finally block in runMatch clears its
// own, but a signal to this process kills it before finally ever runs - so
// shutdown needs a way to reach them, or a restart leaves a game server and two
// bots per match running forever.
const liveChildren = new Set();

class MatchError extends Error {
	constructor(message, reason) {
		super(message);
		this.name = "MatchError";
		this.reason = reason;
	}
}

/**
 * Build the argv for a bot, based on its file extension.
 * Returns null for an unsupported language.
 */
function botCommand(botFile, port, key) {
	const args = ["-h", "127.0.0.1", "-p", String(port), "-k", String(key)];
	if (botFile.endsWith(".js")) return {command: "node", args: [botFile, ...args]};
	if (botFile.endsWith(".py")) return {command: process.env.PYTHON || "python3", args: [botFile, ...args]};
	return null;
}

/**
 * Kill a child and everything it spawned.
 *
 * Children are started detached so each one leads its own process group, which
 * lets us signal the whole group with a negative pid. A bot that forked would
 * otherwise leave orphans behind.
 */
function killTree(child) {
	if (!child || child.exitCode !== null || child.signalCode !== null) return;
	try {
		process.kill(-child.pid, "SIGKILL");
	} catch (err) {
		// Group already gone, or never started. Fall back to the single pid.
		try { child.kill("SIGKILL"); } catch (ignored) { /* nothing left to kill */ }
	}
}

/**
 * Wait until the game server says it is listening, so bots never connect early.
 */
function waitForServerReady(server, timeoutMs) {
	return new Promise((resolve, reject) => {
		let settled = false;
		let output = "";

		const timer = setTimeout(() => {
			if (settled) return;
			settled = true;
			reject(new MatchError("Game server did not start in time: " + output.trim(), "server_start_failed"));
		}, timeoutMs);

		const onData = (chunk) => {
			output += chunk.toString();
			if (!settled && output.includes("Server start successfully")) {
				settled = true;
				clearTimeout(timer);
				resolve();
			}
		};

		server.stdout.on("data", onData);
		server.stderr.on("data", onData);

		server.once("exit", (code) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			reject(new MatchError("Game server exited during start-up with code " + code + ": " + output.trim(), "server_start_failed"));
		});
	});
}

/**
 * Run one match.
 *
 * @param {object} options
 * @param {string} options.bot1        path to the TEAM_1 bot (.js or .py)
 * @param {string} options.bot2        path to the TEAM_2 bot
 * @param {string} options.replayPath  where to write the .glr
 * @param {number} options.port        loopback port for the game server
 * @param {number} [options.timeoutMs]
 * @param {string} [options.runAsUser] unused for now, see docs/DEPLOYMENT.md
 * @param {function} [options.onServerReady] async, called with the port once the
 *                   game server is listening and before the bots connect. This
 *                   is where a spectator attaches, so no packet is missed.
 * @returns {Promise<object>} the match summary from lib/replayDecoder
 */
async function runMatch(options) {
	const {bot1, bot2, replayPath, port} = options;
	const timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;

	for (const bot of [bot1, bot2]) {
		if (!fs.existsSync(bot)) {
			throw new MatchError("Bot file not found: " + bot, "bot_missing");
		}
	}

	const cmd1 = botCommand(bot1, port, KEY_TEAM_1);
	const cmd2 = botCommand(bot2, port, KEY_TEAM_2);
	if (!cmd1) throw new MatchError("Unsupported bot language: " + bot1, "bot_unsupported");
	if (!cmd2) throw new MatchError("Unsupported bot language: " + bot2, "bot_unsupported");

	fs.mkdirSync(path.dirname(replayPath), {recursive: true});

	const children = [];
	let timer = null;

	const spawnChild = (command, args) => {
		const child = spawn(command, args, {
			cwd: REPO_ROOT,
			detached: true,          // own process group, so killTree can reach forks
			stdio: ["ignore", "pipe", "pipe"],
			env: {
				...process.env,
				// An uploaded bot sits alone in a directory with no PyWS or
				// NodeWS beside it. This is how it finds them.
				AI_TANK_SDK: REPO_ROOT
			}
		});
		children.push(child);
		liveChildren.add(child);
		child.once("exit", () => liveChildren.delete(child));
		return child;
	};

	try {
		const server = spawnChild("node", [
			path.join(REPO_ROOT, "Server", "Server.js"),
			"-h", "127.0.0.1",
			"-p", String(port),
			"-k", String(KEY_TEAM_1), String(KEY_TEAM_2),
			"-r", replayPath
		]);

		const serverLog = [];
		server.stdout.on("data", (c) => serverLog.push(c.toString()));
		server.stderr.on("data", (c) => serverLog.push(c.toString()));

		await waitForServerReady(server, 10000);

		// Attach the spectator before the bots, so the relay records the match
		// from its very first packet.
		if (options.onServerReady) {
			await options.onServerReady(port);
		}

		// The server exits by itself once the match is decided and the replay
		// has been flushed to disk.
		const serverExited = new Promise((resolve) => server.once("exit", resolve));

		spawnChild(cmd1.command, cmd1.args);
		spawnChild(cmd2.command, cmd2.args);

		const timedOut = new Promise((resolve) => {
			timer = setTimeout(() => resolve("timeout"), timeoutMs);
		});

		const outcome = await Promise.race([serverExited.then(() => "finished"), timedOut]);

		if (outcome === "timeout") {
			throw new MatchError("Match exceeded " + timeoutMs + "ms and was killed", "timeout");
		}

		if (!fs.existsSync(replayPath)) {
			throw new MatchError("Match ended without writing a replay: " + serverLog.join("").trim(), "no_replay");
		}

		const summary = decoder.decodeReplayFile(replayPath);
		if (summary.result === "UNKNOWN") {
			throw new MatchError("Replay has no match result, the server probably died", "no_result");
		}

		return summary;
	} finally {
		if (timer) clearTimeout(timer);
		// Nothing survives this function, whatever happened above.
		children.forEach((child) => {
			killTree(child);
			liveChildren.delete(child);
		});
	}
}

/**
 * Kill every process of every running match.
 *
 * For shutdown. Bots are detached so they survive their parent, which is what
 * keeps a match alive across a hiccup but also what leaks them on a restart.
 */
function killAllMatches() {
	const count = liveChildren.size;
	for (const child of liveChildren) {
		killTree(child);
	}
	liveChildren.clear();
	return count;
}

module.exports = {runMatch, killAllMatches, MatchError, KEY_TEAM_1, KEY_TEAM_2};
