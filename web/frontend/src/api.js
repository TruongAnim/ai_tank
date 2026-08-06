// ====================================================================================
// Talking to the backend.
//
// Reads go straight through. Writes attach the Firebase ID token, which is the
// only thing that proves who is calling - the backend verifies it with the
// Admin SDK.
// ====================================================================================

import {idToken} from "./firebase";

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
		throw new Error((payload && payload.error) || ("Request failed: " + res.status));
	}
	return payload;
}

export const api = {
	health: () => call("GET", "/health"),
	me: () => call("GET", "/me"),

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
