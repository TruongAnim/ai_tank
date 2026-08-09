// ====================================================================================
// Talking to the backend.
//
// Reads go straight through. Writes attach the Firebase ID token, which is the
// only thing that proves who is calling - the backend verifies it with the
// Admin SDK.
// ====================================================================================

import {ref} from "vue";
import {idToken} from "./firebase";

/**
 * "firebase" or "dev", from /api/health.
 *
 * It decides whether Firestore is the source of truth. On a dev backend the
 * data lives in memory and Firestore is empty, so a listener there would
 * happily report zero matches and overwrite what the API just returned.
 */
export const backendMode = ref(null);

/**
 * Port the browser should use for the relay, or null for this same origin.
 * Behind TLS the relay is proxied onto the site's origin, so a hard-coded
 * port would try wss://example.com:8081 and fail.
 */
export const relayPort = ref(null);

/**
 * Arena limits, from /api/health. Changed in Firestore without a deploy, so
 * treat these as the current value rather than a constant - see
 * docs/SETTINGS.md.
 *
 * These defaults only apply for the moment before the first health check
 * answers. The backend enforces the real ones either way.
 */
export const limits = ref({maxBotsPerUser: 5, maxConcurrentMatches: 5});

async function call(method, url, body) {
	const headers = {};
	if (body) headers["Content-Type"] = "application/json";

	const token = await idToken();
	if (token) headers.Authorization = "Bearer " + token;

	const res = await fetch("/api" + url, {
		method,
		headers,
		body: body ? JSON.stringify(body) : undefined
	});

	let payload = null;
	try {
		payload = await res.json();
	} catch (err) {
		// An empty or non-JSON body, which only happens on an unexpected failure.
	}

	if (!res.ok) {
		const error = new Error((payload && payload.error) || ("Request failed: " + res.status));
		// Callers distinguish "you hit a limit" from "something broke", and the
		// message is written for a person, not for matching against.
		error.status = res.status;
		throw error;
	}
	return payload;
}

export const api = {
	health: async () => {
		const health = await call("GET", "/health");
		if (health.auth) backendMode.value = health.auth;
		relayPort.value = health.relayPort === undefined ? null : health.relayPort;
		if (health.limits) limits.value = health.limits;
		return health;
	},
	me: () => call("GET", "/me"),

	profile: (uid) => call("GET", "/users/" + encodeURIComponent(uid)),

	downloads: () => call("GET", "/downloads"),

	listBots: (uid) => call("GET", "/bots" + (uid ? "?uid=" + encodeURIComponent(uid) : "")),
	uploadBot: (name, language, source) => call("POST", "/bots", {name, language, source}),
	deleteBot: (id) => call("DELETE", "/bots/" + id),

	listMatches: (params = {}) => {
		const query = new URLSearchParams();
		if (params.status) query.set("status", params.status);
		if (params.uid) query.set("uid", params.uid);
		if (params.limit) query.set("limit", params.limit);
		const suffix = query.toString();
		return call("GET", "/matches" + (suffix ? "?" + suffix : ""));
	},
	getMatch: (id) => call("GET", "/matches/" + id),
	challenge: (bot1Id, bot2Id) => call("POST", "/matches", {bot1Id, bot2Id}),

	stats: (uid) => call("GET", "/stats" + (uid ? "?uid=" + encodeURIComponent(uid) : ""))
};
