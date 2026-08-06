// ====================================================================================
// Firebase Admin SDK.
//
// The backend is the only thing that writes to Firestore. Browsers read
// directly through the client SDK, which is what makes the live-updating match
// board free, but every write goes through here where it can be checked.
//
// The Admin SDK bypasses security rules by design, so the rules in
// web/firestore.rules can stay read-only for everyone.
// ====================================================================================

"use strict";

const fs = require("fs");

const {config} = require("../config");

let app = null;
let initialised = false;

/** A setup problem, as opposed to a bug. Reported without a stack trace. */
class FirebaseConfigError extends Error {
	constructor(message) {
		super(message);
		this.name = "FirebaseConfigError";
	}
}

/**
 * Initialise the Admin SDK, once. Returns null when Firebase is not configured,
 * which is a supported state - the arena falls back to the in-memory store.
 */
function getApp() {
	if (initialised) return app;
	initialised = true;

	if (!config.firebase.configured) {
		return null;
	}

	const {initializeApp, cert} = require("firebase-admin/app");
	const where = config.firebase.serviceAccountPath;

	let serviceAccount;
	try {
		serviceAccount = JSON.parse(fs.readFileSync(where, "utf8"));
	} catch (error) {
		throw new FirebaseConfigError(
			"Could not read the service account at " + where + ": " + error.message +
			"\nDownload a fresh one: Firebase console -> Project settings -> Service accounts." +
			"\nSee docs/FIREBASE_SETUP.md step 6."
		);
	}

	try {
		app = initializeApp({
			credential: cert(serviceAccount),
			projectId: config.firebase.projectId || serviceAccount.project_id
		});
	} catch (error) {
		throw new FirebaseConfigError(
			"The file at " + where + " is not a valid service account key: " + error.message +
			"\nIt should be the JSON downloaded from Project settings -> Service accounts," +
			"\nnot the web app config from Project settings -> General." +
			"\nSee docs/FIREBASE_SETUP.md step 6."
		);
	}

	return app;
}

function getDb() {
	const instance = getApp();
	if (!instance) return null;
	const {getFirestore} = require("firebase-admin/firestore");
	return getFirestore(instance);
}

function getAuth() {
	const instance = getApp();
	if (!instance) return null;
	const {getAuth: authFor} = require("firebase-admin/auth");
	return authFor(instance);
}

module.exports = {getApp, getDb, getAuth, FirebaseConfigError};
