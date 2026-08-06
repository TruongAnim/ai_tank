// ====================================================================================
// Store tests.
//
//   node web/backend/test/store.test.js
//
// These run against MemoryStore. FirestoreStore implements the same interface
// and is exercised by check-config.js against a real project - there is no
// emulator here, so anything Firestore-specific (increments, indexes) is only
// proven once you point it at your own project.
// ====================================================================================

"use strict";

const {MemoryStore} = require("../src/data/memoryStore");

let failures = 0;

function check(name, condition, detail) {
	if (condition) {
		console.log("  ok    " + name);
	} else {
		failures++;
		console.log("  FAIL  " + name + (detail ? " -> " + detail : ""));
	}
}

async function main() {
	console.log("store");
	const store = new MemoryStore();

	const alice = await store.upsertUser({uid: "u-alice", displayName: "Alice", photoURL: null});
	const bob = await store.upsertUser({uid: "u-bob", displayName: "Bob", photoURL: null});
	check("a user can be created", alice.uid === "u-alice" && Boolean(alice.createdAt));

	const again = await store.upsertUser({uid: "u-alice", displayName: "Alice Renamed"});
	check("upsert keeps createdAt and updates the name",
		again.createdAt === alice.createdAt && again.displayName === "Alice Renamed");

	const aBot = await store.createBot({
		ownerUid: alice.uid, ownerName: "Alice", name: "Sniper", language: "py", filename: "sniper.py"
	});
	const bBot = await store.createBot({
		ownerUid: bob.uid, ownerName: "Bob", name: "Rusher", language: "js", filename: "rusher.js"
	});
	check("bots get distinct ids", aBot.id !== bBot.id);
	check("a bot starts with a clean record", aBot.matches === 0 && aBot.wins === 0);

	const aliceBots = await store.listBots({ownerUid: alice.uid});
	check("bots are listed per owner", aliceBots.length === 1 && aliceBots[0].id === aBot.id,
		"got " + aliceBots.length);

	const match = await store.createMatch({
		p1: {ownerUid: alice.uid, botId: aBot.id, botName: "Sniper", displayName: "Alice"},
		p2: {ownerUid: bob.uid, botId: bBot.id, botName: "Rusher", displayName: "Bob"}
	});
	check("a new match is queued", match.status === "queued" && match.result === null);

	await store.updateMatch(match.id, {status: "running", startedAt: new Date().toISOString()});
	const running = await store.listMatches({status: "running"});
	check("running matches can be listed", running.length === 1 && running[0].id === match.id);

	await store.updateMatch(match.id, {
		status: "finished", result: "TEAM_1_WIN", durationSeconds: 42.5,
		finishedAt: new Date().toISOString()
	});
	await store.recordOutcome(match.id, "TEAM_1_WIN");

	const winner = await store.getBot(aBot.id);
	const loser = await store.getBot(bBot.id);
	check("the winning bot is credited", winner.wins === 1 && winner.losses === 0 && winner.matches === 1,
		JSON.stringify({wins: winner.wins, losses: winner.losses}));
	check("the losing bot is debited", loser.losses === 1 && loser.wins === 0 && loser.matches === 1,
		JSON.stringify({wins: loser.wins, losses: loser.losses}));

	const both = await store.listMatches({uid: bob.uid});
	check("a match is found from either side", both.length === 1);

	const site = await store.stats();
	check("site stats count everything",
		site.users === 2 && site.bots === 2 && site.matches === 1 && site.finished === 1,
		JSON.stringify(site));
	check("site stats group bots by language",
		site.botsByLanguage.py === 1 && site.botsByLanguage.js === 1,
		JSON.stringify(site.botsByLanguage));
	check("site stats average the duration", site.averageSeconds === 42.5, String(site.averageSeconds));

	const mine = await store.stats({uid: alice.uid});
	check("per-user stats only count that user's bots", mine.bots === 1, JSON.stringify(mine));

	// A deleted bot must not break a match that already used it.
	await store.deleteBot(aBot.id);
	const after = await store.createMatch({
		p1: {ownerUid: alice.uid, botId: aBot.id, botName: "Sniper", displayName: "Alice"},
		p2: {ownerUid: bob.uid, botId: bBot.id, botName: "Rusher", displayName: "Bob"}
	});
	let survived = true;
	try {
		await store.recordOutcome(after.id, "TEAM_2_WIN");
	} catch (error) {
		survived = false;
	}
	check("a deleted bot does not break outcome recording", survived);

	console.log("");
	if (failures > 0) {
		console.log("FAILED: " + failures + " check(s)");
		process.exit(1);
	}
	console.log("All checks passed.");
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
