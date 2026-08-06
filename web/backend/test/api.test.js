// ====================================================================================
// API tests: upload two bots, challenge, watch the match run to completion.
//
//   node web/backend/test/api.test.js
//
// Runs against the in-memory store on throwaway ports, so it never touches a
// real Firebase project. With no service account configured every request is
// the same local developer, which is exactly what makes this runnable offline.
//
// The last case is the slow one: it plays a whole match, up to ~150 seconds.
// ====================================================================================

"use strict";

const express = require("express");
const fs = require("fs");
const os = require("os");
const path = require("path");

// Force the unconfigured path even on a machine that has a real service
// account in .env: these tests must never touch a live Firebase project, and
// an empty value here wins because config.js only falls back to .env for keys
// that are absent from the environment.
process.env.FIREBASE_SERVICE_ACCOUNT = "";

process.env.BOT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "arena-bots-"));
process.env.REPLAY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "arena-replays-"));
process.env.GAME_PORT_START = "3170";
process.env.MAX_CONCURRENT_MATCHES = "2";

const {config} = require("../src/config");
const {MemoryStore} = require("../src/data/memoryStore");
const {createRouter} = require("../src/api/routes");
const {Relay} = require("../src/live/relay");
const {MatchQueue} = require("../src/queue/matchQueue");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const HTTP_PORT = 8171;
const RELAY_PORT = 8172;
const BASE = "http://127.0.0.1:" + HTTP_PORT + "/api";

let failures = 0;

function check(name, condition, detail) {
	if (condition) {
		console.log("  ok    " + name);
	} else {
		failures++;
		console.log("  FAIL  " + name + (detail ? " -> " + detail : ""));
	}
}

async function call(method, url, body) {
	const res = await fetch(BASE + url, {
		method,
		headers: body ? {"Content-Type": "application/json"} : {},
		body: body ? JSON.stringify(body) : undefined
	});
	let json = null;
	try { json = await res.json(); } catch (err) { /* empty body */ }
	return {status: res.status, body: json};
}

async function main() {
	console.log("api");

	const store = new MemoryStore();
	const relay = new Relay();
	const queue = new MatchQueue({store, relay});
	await relay.listen(RELAY_PORT);

	const app = express();
	app.use("/api", createRouter({store, queue, relay}));
	const server = app.listen(HTTP_PORT);
	await new Promise((resolve) => server.once("listening", resolve));

	try {
		const health = await call("GET", "/health");
		check("health reports the store and queue",
			health.status === 200 && health.body.store === "memory" && health.body.queue.slots === 2,
			JSON.stringify(health.body));

		const me = await call("GET", "/me");
		check("an unconfigured arena identifies a dev user",
			me.status === 200 && me.body.user && me.body.user.dev === true,
			JSON.stringify(me.body));

		// ------------------------------------------------------------ upload
		const pySource = fs.readFileSync(path.join(REPO_ROOT, "Bots/Python/Client.py"), "utf8");
		const jsSource = fs.readFileSync(path.join(REPO_ROOT, "Bots/Javascript/Client.js"), "utf8");

		const bad = await call("POST", "/bots", {name: "", language: "py", source: pySource});
		check("a nameless bot is rejected", bad.status === 400, String(bad.status));

		const badLang = await call("POST", "/bots", {name: "x", language: "rb", source: "puts 1"});
		check("an unsupported language is rejected", badLang.status === 400, String(badLang.status));

		const empty = await call("POST", "/bots", {name: "x", language: "py", source: "   "});
		check("an empty file is rejected", empty.status === 400, String(empty.status));

		const huge = await call("POST", "/bots", {name: "x", language: "py", source: "#".repeat(300 * 1024)});
		check("an oversized file is rejected", huge.status === 413, String(huge.status));

		const up1 = await call("POST", "/bots", {name: "Pythonista", language: "py", source: pySource});
		const up2 = await call("POST", "/bots", {name: "Jaeger", language: "js", source: jsSource});
		check("a python bot uploads", up1.status === 201 && up1.body.bot.id, JSON.stringify(up1.body));
		check("a javascript bot uploads", up2.status === 201 && up2.body.bot.id, JSON.stringify(up2.body));

		const bot1 = up1.body.bot;
		const bot2 = up2.body.bot;

		check("the stored filename comes from the id, not the user",
			bot1.filename === bot1.id + ".py",
			bot1.filename);
		check("the file actually landed on disk",
			fs.existsSync(path.join(config.botDir, bot1.filename)));

		const listed = await call("GET", "/bots");
		check("uploaded bots are listed", listed.body.bots.length === 2, String(listed.body.bots.length));

		// --------------------------------------------------------- challenge
		const selfFight = await call("POST", "/matches", {bot1Id: bot1.id, bot2Id: bot1.id});
		check("a bot cannot fight itself", selfFight.status === 400, String(selfFight.status));

		const missing = await call("POST", "/matches", {bot1Id: bot1.id, bot2Id: "nope"});
		check("challenging a missing bot is rejected", missing.status === 404, String(missing.status));

		const created = await call("POST", "/matches", {bot1Id: bot1.id, bot2Id: bot2.id});
		check("a challenge is accepted and queued",
			created.status === 201 && created.body.match.status === "queued",
			JSON.stringify(created.body.match && created.body.match.status));

		const matchId = created.body.match.id;

		// ------------------------------------------------------- run to done
		console.log("        (playing a real match, this takes a while)");
		const finished = await waitFor(async () => {
			const res = await call("GET", "/matches/" + matchId);
			const m = res.body.match;
			return (m.status === "finished" || m.status === "failed") ? m : null;
		}, 200000);

		check("the match finished rather than failing",
			finished && finished.status === "finished",
			finished ? finished.status + " " + (finished.errorMessage || "") : "timed out");
		check("the match recorded a result",
			finished && ["TEAM_1_WIN", "TEAM_2_WIN", "DRAW", "BAD_DRAW"].includes(finished.result),
			finished && finished.result);

		// A result alone is not proof the bots played. Bots that fail to start
		// forfeit, which the server reports as a perfectly valid BAD_DRAW after
		// a fraction of a second - so check that a real game happened.
		check("the bots actually played, not forfeited on startup",
			finished && finished.durationSeconds > 5,
			finished && finished.durationSeconds + "s / " + finished.result);
		check("the replay was written",
			finished && finished.replayPath &&
			fs.existsSync(path.join(config.replayDir, finished.replayPath)),
			finished && finished.replayPath);

		const after1 = await call("GET", "/bots?uid=" + encodeURIComponent(bot1.ownerUid));
		const counted = after1.body.bots.reduce((n, b) => n + b.matches, 0);
		check("both bots have their match counted", counted === 2, String(counted));

		const stats = await call("GET", "/stats");
		check("stats see the finished match",
			stats.body.stats.finished === 1 && stats.body.stats.bots === 2,
			JSON.stringify(stats.body.stats));
		check("stats group bots by language",
			stats.body.stats.botsByLanguage.py === 1 && stats.body.stats.botsByLanguage.js === 1,
			JSON.stringify(stats.body.stats.botsByLanguage));
	} finally {
		server.close();
		relay.close();
		fs.rmSync(config.botDir, {recursive: true, force: true});
		fs.rmSync(config.replayDir, {recursive: true, force: true});
	}

	console.log("");
	if (failures > 0) {
		console.log("FAILED: " + failures + " check(s)");
		process.exit(1);
	}
	console.log("All checks passed.");
	process.exit(0);
}

async function waitFor(probe, timeoutMs) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const value = await probe();
		if (value) return value;
		await new Promise((resolve) => setTimeout(resolve, 1000));
	}
	return null;
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
