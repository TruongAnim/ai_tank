// ====================================================================================
// In-memory store.
//
// Used when Firebase is not configured, and by the tests. Same interface as
// firestoreStore, so nothing above this layer knows the difference.
// Everything is lost on restart, which is fine for both of those uses.
// ====================================================================================

"use strict";

const crypto = require("crypto");

function newId() {
	return crypto.randomBytes(9).toString("base64url");
}

class MemoryStore {
	constructor() {
		this.users = new Map();
		this.bots = new Map();     // botId -> bot
		this.matches = new Map();  // matchId -> match
		this.settings = null;      // null means "use the defaults"
	}

	get kind() {
		return "memory";
	}

	/** @see data/settings.js. Null here, so the defaults apply. */
	async readSettings() {
		return this.settings;
	}

	async upsertUser(user) {
		const existing = this.users.get(user.uid) || {createdAt: new Date().toISOString()};
		const record = {
			...existing,
			uid: user.uid,
			displayName: user.displayName,
			photoURL: user.photoURL || null,
			lastSeenAt: new Date().toISOString()
		};
		this.users.set(user.uid, record);
		return record;
	}

	async getUser(uid) {
		return this.users.get(uid) || null;
	}

	async createBot(bot) {
		const record = {
			id: newId(),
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
		this.bots.set(record.id, record);
		return record;
	}

	async getBot(botId) {
		return this.bots.get(botId) || null;
	}

	async updateBot(botId, patch) {
		const existing = this.bots.get(botId);
		if (!existing) return null;
		const updated = {...existing, ...patch};
		this.bots.set(botId, updated);
		return updated;
	}

	async listBots(options = {}) {
		let all = Array.from(this.bots.values());
		if (options.ownerUid) {
			all = all.filter((b) => b.ownerUid === options.ownerUid);
		}
		all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
		return options.limit ? all.slice(0, options.limit) : all;
	}

	async deleteBot(botId) {
		return this.bots.delete(botId);
	}

	async createMatch(match) {
		const record = {
			id: newId(),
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
		this.matches.set(record.id, record);
		return record;
	}

	async updateMatch(matchId, patch) {
		const existing = this.matches.get(matchId);
		if (!existing) return null;
		const updated = {...existing, ...patch};
		this.matches.set(matchId, updated);
		return updated;
	}

	async getMatch(matchId) {
		return this.matches.get(matchId) || null;
	}

	async listMatches(options = {}) {
		let all = Array.from(this.matches.values());
		if (options.status) {
			all = all.filter((m) => m.status === options.status);
		}
		if (options.uid) {
			all = all.filter((m) => m.p1.ownerUid === options.uid || m.p2.ownerUid === options.uid);
		}
		all.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
		return options.limit ? all.slice(0, options.limit) : all;
	}

	async recordOutcome(matchId, result) {
		const match = await this.getMatch(matchId);
		if (!match) return;

		const outcomes = [
			[match.p1.botId, result === "TEAM_1_WIN" ? "wins" : (result === "TEAM_2_WIN" ? "losses" : "draws")],
			[match.p2.botId, result === "TEAM_2_WIN" ? "wins" : (result === "TEAM_1_WIN" ? "losses" : "draws")]
		];

		for (const [botId, field] of outcomes) {
			const bot = this.bots.get(botId);
			if (bot) {
				bot.matches += 1;
				bot[field] += 1;
			}
		}
	}

	async stats(options = {}) {
		const bots = await this.listBots(options.uid ? {ownerUid: options.uid} : {});
		const matches = await this.listMatches(options.uid ? {uid: options.uid} : {});

		const byResult = {TEAM_1_WIN: 0, TEAM_2_WIN: 0, DRAW: 0, BAD_DRAW: 0};
		let finished = 0;
		let running = 0;
		let queued = 0;
		let failed = 0;
		let totalSeconds = 0;

		for (const match of matches) {
			if (match.status === "finished") {
				finished++;
				if (match.result in byResult) byResult[match.result]++;
				totalSeconds += match.durationSeconds || 0;
			} else if (match.status === "running") running++;
			else if (match.status === "queued") queued++;
			else if (match.status === "failed") failed++;
		}

		return {
			users: options.uid ? 1 : this.users.size,
			bots: bots.length,
			botsByLanguage: countBy(bots, "language"),
			matches: matches.length,
			finished, running, queued, failed,
			byResult,
			averageSeconds: finished ? Math.round((totalSeconds / finished) * 10) / 10 : 0
		};
	}
}

function countBy(items, field) {
	const out = {};
	for (const item of items) {
		out[item[field]] = (out[item[field]] || 0) + 1;
	}
	return out;
}

module.exports = {MemoryStore, countBy};
