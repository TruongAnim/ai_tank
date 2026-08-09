// ====================================================================================
// Arena settings you can change without a deploy.
//
// One Firestore document, settings/arena:
//
//   maxBotsPerUser         how many bots one person may keep
//   maxConcurrentMatches   how many matches may be in flight before new
//                          challenges are turned away
//
// Edit it in the Firestore console and the change takes effect within
// CACHE_MS. Nothing has to restart.
//
// Why a document rather than Firebase Remote Config: Remote Config is built
// for client apps and its server-side template is a second API to keep
// working. This is one read of a store we already talk to, it falls back to
// the environment when Firebase is not configured at all, and it is editable
// in a console the arena already uses. See docs/SETTINGS.md.
// ====================================================================================

"use strict";

const {config} = require("../config");

// Long enough that a burst of uploads is one read, short enough that changing
// a limit feels immediate.
const CACHE_MS = 30000;

let cache = null;
let cachedAt = 0;

/** What the settings are when the document is missing or unreadable. */
function defaults() {
	return {
		maxBotsPerUser: config.maxBotsPerUser,
		maxConcurrentMatches: config.maxConcurrentMatches
	};
}

/**
 * A positive whole number, or the fallback.
 *
 * A typo in the console must not take the arena down, and it must never
 * produce a limit of zero - that would lock everyone out of a friends-only
 * arena with no way back except editing the document again.
 */
function positiveInt(value, fallback) {
	const n = typeof value === "number" ? value : parseInt(value, 10);
	return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

/**
 * The current settings.
 *
 * Never rejects. A store that is down or a document full of nonsense both end
 * up as the defaults, because refusing every upload is a worse failure than
 * briefly using the wrong limit.
 *
 * @param {object} store
 * @returns {Promise<{maxBotsPerUser: number, maxConcurrentMatches: number}>}
 */
async function getSettings(store) {
	const now = Date.now();
	if (cache && now - cachedAt < CACHE_MS) return cache;

	const base = defaults();
	let raw = null;
	try {
		raw = store && store.readSettings ? await store.readSettings() : null;
	} catch (error) {
		console.error("[settings] could not be read, using defaults:", error.message);
	}

	cache = raw ? {
		maxBotsPerUser: positiveInt(raw.maxBotsPerUser, base.maxBotsPerUser),
		maxConcurrentMatches: positiveInt(raw.maxConcurrentMatches, base.maxConcurrentMatches)
	} : base;
	cachedAt = now;

	return cache;
}

/** Drop the cache. For tests, and for anything that writes settings. */
function clearSettingsCache() {
	cache = null;
	cachedAt = 0;
}

module.exports = {getSettings, clearSettingsCache, defaults, CACHE_MS};
