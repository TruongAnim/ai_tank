// ====================================================================================
// HTTP API.
//
// Reads are open: watching matches and browsing the board need no account.
// Anything that changes something needs a Firebase ID token.
//
// The browser also reads Firestore directly for the live-updating board. These
// endpoints exist for the things a browser must not do itself: writing, and
// running matches.
// ====================================================================================

"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");

const {config} = require("../config");
const {identify, requireUser, AuthError} = require("../firebase/auth");
const {getSettings} = require("../data/settings");
const {createDownloadRouter} = require("./downloads");

// A bot is one file. Anything this size is not a tank bot.
const MAX_BOT_BYTES = 256 * 1024;
const LANGUAGES = {py: ".py", js: ".js"};

function createRouter({store, queue, relay}) {
	const router = express.Router();
	router.use(express.json({limit: "1mb"}));

	// ------------------------------------------------------------------ who
	router.get("/health", wrap(async (req, res) => {
		res.json({
			ok: true,
			store: store.kind,
			queue: queue.status,
			// So the page can say "4 of 5" before anyone presses anything,
			// rather than only explaining the limit by refusing.
			limits: await getSettings(store),
			// "dev" means no Firebase project is configured, so this backend
			// accepts unauthenticated writes and attributes them all to one
			// local developer. The frontend mirrors that instead of asking for
			// a sign-in that cannot work.
			auth: config.firebase.configured ? "firebase" : "dev",
			// null means "the relay is on this same origin", which is how it
			// is served in production. See docs/DEPLOYMENT.md.
			relayPort: config.relayPublicPort
		});
	}));

	router.get("/me", wrap(async (req, res) => {
		const user = await identify(req);
		if (!user) return res.json({user: null});
		await store.upsertUser(user);
		res.json({user});
	}));

	// Bot templates and the rules document, for the guide page.
	router.use("/downloads", createDownloadRouter());

	router.get("/users/:uid", wrap(async (req, res) => {
		const uid = req.params.uid;
		const [user, bots, stats] = await Promise.all([
			store.getUser(uid),
			store.listBots({ownerUid: uid}),
			store.stats({uid})
		]);

		// Someone can own bots without a user record - the record is written
		// when they call /me, and a profile may be opened from a bot row before
		// that ever happens. Rebuild enough of one from the bots.
		const profile = user || (bots.length ? {
			uid,
			displayName: bots[0].ownerName,
			photoURL: null,
			createdAt: bots[bots.length - 1].createdAt
		} : null);

		if (!profile) throw new ApiError(404, "No such player.");
		res.json({user: profile, bots, stats});
	}));

	// ------------------------------------------------------------------ bots
	router.get("/bots", wrap(async (req, res) => {
		const bots = await store.listBots({
			ownerUid: req.query.uid || undefined,
			limit: clampLimit(req.query.limit)
		});
		res.json({bots});
	}));

	router.post("/bots", wrap(async (req, res) => {
		const user = await requireUser(req);
		const {name, language, source} = req.body || {};

		if (!name || typeof name !== "string" || name.trim().length === 0) {
			throw new ApiError(400, "Give the bot a name.");
		}
		if (!(language in LANGUAGES)) {
			throw new ApiError(400, "Language must be 'py' or 'js'.");
		}
		if (typeof source !== "string" || source.trim().length === 0) {
			throw new ApiError(400, "The bot file is empty.");
		}
		if (Buffer.byteLength(source, "utf8") > MAX_BOT_BYTES) {
			throw new ApiError(413, "That file is larger than " + (MAX_BOT_BYTES / 1024) + " KB.");
		}

		// Checked here rather than in the browser because the browser is not
		// where the rule lives - anyone can POST straight at this endpoint.
		const {maxBotsPerUser} = await getSettings(store);
		const mine = await store.listBots({ownerUid: user.uid});
		if (mine.length >= maxBotsPerUser) {
			throw new ApiError(409,
				"You already have " + plural(mine.length, "bot", "bots") + " and the limit is " +
				maxBotsPerUser + ". Delete an old one before uploading another.");
		}

		await store.upsertUser(user);
		const bot = await store.createBot({
			ownerUid: user.uid,
			ownerName: user.displayName,
			name: name.trim().slice(0, 60),
			language,
			filename: "pending"
		});

		// The filename is derived from the id, never from anything the user
		// typed, so an uploaded name can never escape the bot directory.
		const filename = bot.id + LANGUAGES[language];
		fs.mkdirSync(config.botDir, {recursive: true});
		fs.writeFileSync(path.join(config.botDir, filename), source, "utf8");

		const saved = await store.updateBot(bot.id, {filename});
		res.status(201).json({bot: saved});
	}));

	router.delete("/bots/:id", wrap(async (req, res) => {
		const user = await requireUser(req);
		const bot = await store.getBot(req.params.id);
		if (!bot) throw new ApiError(404, "No such bot.");
		if (bot.ownerUid !== user.uid) throw new ApiError(403, "That is not your bot.");

		await store.deleteBot(bot.id);
		// The file stays on disk: finished matches still reference it, and a
		// replay is worthless if the bots behind it have vanished.
		res.json({ok: true});
	}));

	// --------------------------------------------------------------- matches
	router.get("/matches", wrap(async (req, res) => {
		const matches = await store.listMatches({
			status: req.query.status || undefined,
			uid: req.query.uid || undefined,
			limit: clampLimit(req.query.limit) || 50
		});
		res.json({matches, queue: queue.status});
	}));

	router.get("/matches/:id", wrap(async (req, res) => {
		const match = await store.getMatch(req.params.id);
		if (!match) throw new ApiError(404, "No such match.");
		res.json({match, live: relay.isLive(match.id)});
	}));

	router.post("/matches", wrap(async (req, res) => {
		const user = await requireUser(req);
		const {bot1Id, bot2Id} = req.body || {};

		if (!bot1Id || !bot2Id) throw new ApiError(400, "Pick two bots.");
		if (bot1Id === bot2Id) throw new ApiError(400, "A bot cannot fight itself. Upload a copy first.");

		// Deliberately not atomic. Two people pressing Fight in the same
		// instant can both pass this and make one match too many, which costs
		// a few percent of a core - not worth a lock or a transaction. The
		// queue's own slot count is the real ceiling; this is the polite
		// refusal that happens before anyone waits.
		const {maxConcurrentMatches} = await getSettings(store);
		const inFlight = queue.status.running + queue.status.queued;
		if (inFlight >= maxConcurrentMatches) {
			throw new ApiError(429,
				"The arena is busy - " + plural(inFlight, "match", "matches") +
				" already going, and " + maxConcurrentMatches + " is the limit." +
				" Try again in a minute.");
		}

		const [bot1, bot2] = await Promise.all([store.getBot(bot1Id), store.getBot(bot2Id)]);
		if (!bot1 || !bot2) throw new ApiError(404, "One of those bots no longer exists.");

		// You start challenges with your own bot. Anyone may be challenged.
		if (bot1.ownerUid !== user.uid) {
			throw new ApiError(403, "The first bot has to be one of yours.");
		}

		await store.upsertUser(user);
		const match = await store.createMatch({
			p1: participant(bot1),
			p2: participant(bot2)
		});

		queue.enqueue(match.id);
		res.status(201).json({match, queue: queue.status});
	}));

	// ----------------------------------------------------------------- stats
	router.get("/stats", wrap(async (req, res) => {
		const stats = await store.stats({uid: req.query.uid || undefined});
		res.json({stats, queue: queue.status});
	}));

	// --------------------------------------------------------------- errors
	router.use((error, req, res, next) => {
		const status = error instanceof AuthError ? error.status : (error.status || 500);
		if (status >= 500) {
			console.error("[api]", error);
		}
		res.status(status).json({error: error.message || "Something went wrong."});
	});

	return router;
}

function participant(bot) {
	return {
		ownerUid: bot.ownerUid,
		displayName: bot.ownerName,
		botId: bot.id,
		botName: bot.name,
		language: bot.language,
		filename: bot.filename
	};
}

class ApiError extends Error {
	constructor(status, message) {
		super(message);
		this.status = status;
	}
}

/** Async route handlers need their rejections handed to express. */
function wrap(handler) {
	return (req, res, next) => handler(req, res, next).catch(next);
}

/** "1 match", "3 matches". These strings are read by people at a bad moment. */
function plural(n, one, many) {
	return n + " " + (n === 1 ? one : many);
}

function clampLimit(value) {
	const n = parseInt(value, 10);
	if (!n || n < 1) return null;
	return Math.min(n, 200);
}

module.exports = {createRouter, ApiError, MAX_BOT_BYTES};
