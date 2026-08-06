// ====================================================================================
// Turning a Firebase ID token into a user.
//
// The browser signs in with the Firebase client SDK and sends the resulting ID
// token as "Authorization: Bearer <token>". Only Firebase can mint a valid
// token, so verifying it here is what proves who is calling.
//
// Spectating needs no account at all - only the endpoints that change something
// require a user.
// ====================================================================================

"use strict";

const {config} = require("../config");
const {getAuth} = require("./admin");

class AuthError extends Error {
	constructor(message) {
		super(message);
		this.name = "AuthError";
		this.status = 401;
	}
}

/**
 * Identify the caller of a request.
 *
 * @param {http.IncomingMessage} req
 * @returns {Promise<object|null>} {uid, displayName, photoURL, email} or null
 *                                 when the request carries no credentials
 */
async function identify(req) {
	const header = req.headers.authorization || "";
	const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;

	const auth = getAuth();

	if (!auth) {
		// No Firebase project yet. Everything is the same local developer, so
		// the arena can be worked on before the console setup is done.
		return {...config.devUser, dev: true};
	}

	if (!token) return null;

	let decoded;
	try {
		decoded = await auth.verifyIdToken(token);
	} catch (error) {
		throw new AuthError("Invalid or expired sign-in token");
	}

	return {
		uid: decoded.uid,
		displayName: decoded.name || decoded.email || "Player",
		photoURL: decoded.picture || null,
		email: decoded.email || null,
		dev: false
	};
}

/** Same as identify, but refuses anonymous callers. */
async function require_(req) {
	const user = await identify(req);
	if (!user) {
		throw new AuthError("Sign in to do that");
	}
	return user;
}

module.exports = {identify, requireUser: require_, AuthError};
