// ====================================================================================
// The match queue.
//
// Challenges land here, wait for a free slot, then run. Five slots by default -
// measured, five concurrent matches cost about 7% of one core and 600 MB, so
// the limit is a policy choice rather than a hardware one.
//
// The queue is in-process on purpose. One VPS, one backend, five slots: an
// array and a counter beat a Redis dependency. The seam for splitting the judge
// onto another machine later is runMatch(), not this file.
// ====================================================================================

"use strict";

const fs = require("fs");
const path = require("path");

const {config} = require("../config");
const {runMatch, MatchError} = require("../judge/runMatch");
const {attachSpectator} = require("../live/spectator");
const {PortPool} = require("./portPool");

class MatchQueue {
	/**
	 * @param {object} deps
	 * @param {object} deps.store
	 * @param {Relay} deps.relay
	 */
	constructor({store, relay}) {
		this.store = store;
		this.relay = relay;
		this.ports = new PortPool(config.gamePortStart, config.maxConcurrentMatches);
		this.pending = [];
		this.running = new Map(); // matchId -> {startedAt}
		this.log = (...args) => console.log("[queue]", ...args);
	}

	get status() {
		return {
			running: this.running.size,
			queued: this.pending.length,
			slots: config.maxConcurrentMatches
		};
	}

	/**
	 * A backend restart leaves matches marked running that no longer are.
	 * Nothing is going to finish them, so fail them rather than leave the board
	 * showing matches that will never end.
	 */
	async reconcileOnBoot() {
		const stuck = await this.store.listMatches({status: "running", limit: 100});
		const queued = await this.store.listMatches({status: "queued", limit: 100});

		for (const match of stuck) {
			await this.store.updateMatch(match.id, {
				status: "failed",
				errorMessage: "The arena restarted while this match was running",
				finishedAt: new Date().toISOString()
			});
		}
		if (stuck.length) this.log("failed " + stuck.length + " match(es) left running by a restart");

		// Queued matches never started, so they are safe to pick up again.
		for (const match of queued.reverse()) {
			this.pending.push(match.id);
		}
		if (queued.length) this.log("resumed " + queued.length + " queued match(es)");

		this.pump();
	}

	enqueue(matchId) {
		this.pending.push(matchId);
		this.pump();
	}

	/** Start as many queued matches as there are free slots. */
	pump() {
		while (this.pending.length > 0 && this.running.size < config.maxConcurrentMatches) {
			const matchId = this.pending.shift();
			this.start(matchId).catch((error) => {
				this.log("unexpected failure on " + matchId, error);
			});
		}
	}

	async start(matchId) {
		const match = await this.store.getMatch(matchId);
		if (!match) {
			this.log("match " + matchId + " disappeared before it started");
			return;
		}

		const port = this.ports.take();
		if (port === null) {
			// Should not happen: slots and ports are the same number. Put it
			// back rather than dropping the match.
			this.pending.unshift(matchId);
			return;
		}

		this.running.set(matchId, {startedAt: Date.now()});

		const replayPath = path.join(config.replayDir, matchId + ".glr");
		const stream = this.relay.openStream(matchId);
		let spectator = null;

		await this.store.updateMatch(matchId, {
			status: "running",
			startedAt: new Date().toISOString()
		});

		this.log("start " + matchId + " on port " + port +
			" (" + match.p1.botName + " vs " + match.p2.botName + ")");

		try {
			const bot1 = path.join(config.botDir, match.p1.filename);
			const bot2 = path.join(config.botDir, match.p2.filename);

			const summary = await runMatch({
				bot1,
				bot2,
				replayPath,
				port,
				onServerReady: async (readyPort) => {
					spectator = await attachSpectator({port: readyPort, stream});
				}
			});

			await this.store.updateMatch(matchId, {
				status: "finished",
				result: summary.result,
				durationSeconds: summary.seconds,
				finishedAt: new Date().toISOString(),
				replayPath: path.basename(replayPath)
			});
			await this.store.recordOutcome(matchId, summary.result);

			this.log("done  " + matchId + " -> " + summary.result + " after " + summary.seconds + "s");
		} catch (error) {
			const reason = error instanceof MatchError ? error.reason : "internal_error";
			await this.store.updateMatch(matchId, {
				status: "failed",
				errorMessage: describeFailure(reason, error.message),
				finishedAt: new Date().toISOString()
			});
			this.log("fail  " + matchId + " -> " + reason + ": " + error.message);
		} finally {
			if (spectator) spectator.close();
			this.relay.closeStream(matchId);
			this.ports.release(port);
			this.running.delete(matchId);
			this.pump();
		}
	}
}

/** Turn an internal reason into something a player can act on. */
function describeFailure(reason, message) {
	switch (reason) {
		case "bot_missing":
			return "One of the bot files is missing from the server.";
		case "bot_unsupported":
			return "That bot is not a .py or .js file.";
		case "timeout":
			return "The match ran too long and was stopped. A bot probably hung.";
		case "no_replay":
		case "no_result":
			return "The match ended without a result. One of the bots may have crashed the game.";
		default:
			return message;
	}
}

module.exports = {MatchQueue};
