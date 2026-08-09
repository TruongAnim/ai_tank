// ====================================================================================
// Limit tests: bots per user, and matches in flight.
//
//   node web/backend/test/limits.test.js
//
// No match is ever played here, so this is the fast one. The queue is a stub
// with a settable status - what matters is that the API refuses at the right
// moment and says something a person can act on, not that a match runs.
// ====================================================================================

"use strict";

const express = require("express");
const fs = require("fs");
const os = require("os");
const path = require("path");

process.env.FIREBASE_SERVICE_ACCOUNT = "";
process.env.BOT_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "arena-limit-bots-"));
process.env.REPLAY_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "arena-limit-replays-"));
process.env.MAX_CONCURRENT_MATCHES = "5";
process.env.MAX_BOTS_PER_USER = "3";

const {MemoryStore} = require("../src/data/memoryStore");
const {createRouter} = require("../src/api/routes");
const {clearSettingsCache} = require("../src/data/settings");

const HTTP_PORT = 8181;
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

/** Enough of a MatchQueue for the routes: a status, and somewhere to enqueue. */
function stubQueue() {
	return {
		status: {running: 0, queued: 0, slots: 5},
		enqueued: [],
		enqueue(id) { this.enqueued.push(id); }
	};
}

async function main() {
	console.log("limits");

	const store = new MemoryStore();
	const queue = stubQueue();
	const relay = {isLive: () => false};

	const app = express();
	app.use("/api", createRouter({store, queue, relay}));
	const server = app.listen(HTTP_PORT);
	await new Promise((resolve) => server.once("listening", resolve));

	const source = "print('hi')\n";

	try {
		clearSettingsCache();

		// ------------------------------------------------------- bot limit
		const health = await call("GET", "/health");
		check("health publishes the limits",
			health.body.limits && health.body.limits.maxBotsPerUser === 3,
			JSON.stringify(health.body.limits));

		for (let i = 1; i <= 3; i++) {
			const res = await call("POST", "/bots", {name: "bot" + i, language: "py", source});
			check("bot " + i + " of 3 uploads", res.status === 201, String(res.status));
		}

		const over = await call("POST", "/bots", {name: "bot4", language: "py", source});
		check("the fourth bot is refused", over.status === 409, String(over.status));
		check("the refusal says how to fix it",
			over.body && /delete/i.test(over.body.error) && /3/.test(over.body.error),
			JSON.stringify(over.body));

		// The limit has to survive deleting and re-uploading, which is the
		// whole point of telling people to delete one.
		const mine = (await call("GET", "/bots")).body.bots;
		await call("DELETE", "/bots/" + mine[0].id);
		const again = await call("POST", "/bots", {name: "replacement", language: "py", source});
		check("deleting one makes room for another", again.status === 201, String(again.status));

		// ---------------------------------------------------- arena is full
		const bots = (await call("GET", "/bots")).body.bots;

		queue.status = {running: 2, queued: 0, slots: 5};
		clearSettingsCache();
		const ok = await call("POST", "/matches", {bot1Id: bots[0].id, bot2Id: bots[1].id});
		check("a match is accepted with slots free", ok.status === 201, String(ok.status));

		queue.status = {running: 5, queued: 0, slots: 5};
		const full = await call("POST", "/matches", {bot1Id: bots[0].id, bot2Id: bots[1].id});
		check("a match is refused when the arena is full", full.status === 429, String(full.status));
		check("the refusal tells you to wait",
			full.body && /try again/i.test(full.body.error),
			JSON.stringify(full.body));

		// "1 matches are already going" is what the first version said, on the
		// screen, to a person who was already being told no.
		queue.status = {running: 1, queued: 0, slots: 1};
		store.settings = {maxConcurrentMatches: 1};
		clearSettingsCache();
		const one = await call("POST", "/matches", {bot1Id: bots[0].id, bot2Id: bots[1].id});
		check("the refusal counts in English",
			one.body && /1 match already going/.test(one.body.error),
			JSON.stringify(one.body));

		// Matches waiting for a slot are already spoken for. Counting only the
		// running ones would let the queue grow without limit behind a full
		// arena, which is the thing this is meant to prevent.
		queue.status = {running: 3, queued: 2, slots: 5};
		const queuedFull = await call("POST", "/matches", {bot1Id: bots[0].id, bot2Id: bots[1].id});
		check("queued matches count towards the limit too",
			queuedFull.status === 429, String(queuedFull.status));

		// ------------------------------------------- settings from the store
		store.settings = {maxBotsPerUser: 99, maxConcurrentMatches: 99};
		clearSettingsCache();
		queue.status = {running: 5, queued: 0, slots: 5};
		const raised = await call("POST", "/matches", {bot1Id: bots[0].id, bot2Id: bots[1].id});
		check("raising the setting lets matches through again",
			raised.status === 201, String(raised.status));

		// A limit of zero would lock everyone out with no way back through the
		// app, so nonsense in the document falls back to the default.
		store.settings = {maxBotsPerUser: 0, maxConcurrentMatches: "banana"};
		clearSettingsCache();
		const nonsense = await call("GET", "/health");
		check("nonsense in the settings falls back to the defaults",
			nonsense.body.limits.maxBotsPerUser === 3 &&
			nonsense.body.limits.maxConcurrentMatches === 5,
			JSON.stringify(nonsense.body.limits));
	} finally {
		server.close();
	}

	console.log("");
	if (failures) {
		console.log(failures + " check(s) failed.");
		process.exit(1);
	}
	console.log("All checks passed.");
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
