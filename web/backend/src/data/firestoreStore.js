// ====================================================================================
// Firestore store.
//
// Collections:
//   users/{uid}          displayName, photoURL, lastSeenAt
//   bots/{botId}         ownerUid, name, language, filename, win/loss counters
//   matches/{matchId}    p1, p2, status, result, timestamps, replayPath
//
// Bots and matches are top level rather than nested under users so the browser
// can listen to "all matches" with one query - that listener is what makes the
// match board update by itself.
//
// Game packets never come near Firestore. A match writes about four documents
// in total; the 10-per-second packet stream goes over the relay WebSocket.
// ====================================================================================

"use strict";

const {countBy} = require("./memoryStore");

const USERS = "users";
const BOTS = "bots";
const MATCHES = "matches";
const SETTINGS = "settings";

class FirestoreStore {
	constructor(db) {
		this.db = db;
	}

	get kind() {
		return "firestore";
	}

	/**
	 * settings/arena, or null if nobody has created it.
	 *
	 * Missing is the normal state on a fresh project, not an error - the
	 * defaults cover it. See data/settings.js and docs/SETTINGS.md.
	 */
	async readSettings() {
		const snapshot = await this.db.collection(SETTINGS).doc("arena").get();
		return snapshot.exists ? snapshot.data() : null;
	}

	async upsertUser(user) {
		const ref = this.db.collection(USERS).doc(user.uid);
		const snapshot = await ref.get();

		const record = {
			uid: user.uid,
			displayName: user.displayName,
			photoURL: user.photoURL || null,
			lastSeenAt: new Date().toISOString()
		};
		if (!snapshot.exists) {
			record.createdAt = new Date().toISOString();
		}

		await ref.set(record, {merge: true});
		return (await ref.get()).data();
	}

	async getUser(uid) {
		const snapshot = await this.db.collection(USERS).doc(uid).get();
		return snapshot.exists ? snapshot.data() : null;
	}

	async createBot(bot) {
		const ref = this.db.collection(BOTS).doc();
		const record = {
			id: ref.id,
			ownerUid: bot.ownerUid,
			ownerName: bot.ownerName,
			name: bot.name,
			language: bot.language,
			filename: bot.filename,
			createdAt: new Date().toISOString(),
			matches: 0,
			wins: 0,
			losses: 0,
			draws: 0
		};
		await ref.set(record);
		return record;
	}

	async getBot(botId) {
		const snapshot = await this.db.collection(BOTS).doc(botId).get();
		return snapshot.exists ? snapshot.data() : null;
	}

	async updateBot(botId, patch) {
		const ref = this.db.collection(BOTS).doc(botId);
		await ref.set(patch, {merge: true});
		const snapshot = await ref.get();
		return snapshot.exists ? snapshot.data() : null;
	}

	async listBots(options = {}) {
		let query = this.db.collection(BOTS);
		if (options.ownerUid) {
			query = query.where("ownerUid", "==", options.ownerUid);
		}
		query = query.orderBy("createdAt", "desc");
		if (options.limit) {
			query = query.limit(options.limit);
		}
		const snapshot = await query.get();
		return snapshot.docs.map((d) => d.data());
	}

	async deleteBot(botId) {
		await this.db.collection(BOTS).doc(botId).delete();
		return true;
	}

	async createMatch(match) {
		const ref = this.db.collection(MATCHES).doc();
		const record = {
			id: ref.id,
			p1: match.p1,
			p2: match.p2,
			status: "queued",
			result: null,
			createdAt: new Date().toISOString(),
			startedAt: null,
			finishedAt: null,
			durationSeconds: null,
			replayPath: null,
			errorMessage: null
		};
		await ref.set(record);
		return record;
	}

	async updateMatch(matchId, patch) {
		const ref = this.db.collection(MATCHES).doc(matchId);
		await ref.set(patch, {merge: true});
		const snapshot = await ref.get();
		return snapshot.exists ? snapshot.data() : null;
	}

	async getMatch(matchId) {
		const snapshot = await this.db.collection(MATCHES).doc(matchId).get();
		return snapshot.exists ? snapshot.data() : null;
	}

	async listMatches(options = {}) {
		let query = this.db.collection(MATCHES);
		if (options.status) {
			query = query.where("status", "==", options.status);
		}
		query = query.orderBy("createdAt", "desc");
		if (options.limit) {
			query = query.limit(options.limit);
		}
		const snapshot = await query.get();
		let rows = snapshot.docs.map((d) => d.data());

		// Firestore has no "or" across two fields, and a match belongs to two
		// players. Filtering the recent page here is cheaper than keeping a
		// participants array in sync, at this scale.
		if (options.uid) {
			rows = rows.filter((m) => m.p1.ownerUid === options.uid || m.p2.ownerUid === options.uid);
		}
		return rows;
	}

	async recordOutcome(matchId, result) {
		const match = await this.getMatch(matchId);
		if (!match) return;

		const {FieldValue} = require("firebase-admin/firestore");
		const outcomes = [
			[match.p1.botId, result === "TEAM_1_WIN" ? "wins" : (result === "TEAM_2_WIN" ? "losses" : "draws")],
			[match.p2.botId, result === "TEAM_2_WIN" ? "wins" : (result === "TEAM_1_WIN" ? "losses" : "draws")]
		];

		await Promise.all(outcomes.map(([botId, field]) => {
			if (!botId) return Promise.resolve();
			return this.db.collection(BOTS).doc(botId).set({
				matches: FieldValue.increment(1),
				[field]: FieldValue.increment(1)
			}, {merge: true}).catch(() => {
				// A deleted bot should not fail the match that used it.
			});
		}));
	}

	async stats(options = {}) {
		const bots = await this.listBots(options.uid ? {ownerUid: options.uid} : {});
		// One page is plenty for a friends-scale arena, and it keeps the read
		// count low. Swap for count() aggregations if this ever gets big.
		const matches = await this.listMatches({limit: 1000, uid: options.uid});

		const byResult = {TEAM_1_WIN: 0, TEAM_2_WIN: 0, DRAW: 0, BAD_DRAW: 0};
		let finished = 0, running = 0, queued = 0, failed = 0, totalSeconds = 0;

		for (const match of matches) {
			if (match.status === "finished") {
				finished++;
				if (match.result in byResult) byResult[match.result]++;
				totalSeconds += match.durationSeconds || 0;
			} else if (match.status === "running") running++;
			else if (match.status === "queued") queued++;
			else if (match.status === "failed") failed++;
		}

		let users = 1;
		if (!options.uid) {
			const snapshot = await this.db.collection(USERS).count().get();
			users = snapshot.data().count;
		}

		return {
			users,
			bots: bots.length,
			botsByLanguage: countBy(bots, "language"),
			matches: matches.length,
			finished, running, queued, failed,
			byResult,
			averageSeconds: finished ? Math.round((totalSeconds / finished) * 10) / 10 : 0
		};
	}
}

module.exports = {FirestoreStore};
