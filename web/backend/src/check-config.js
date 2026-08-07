// ====================================================================================
// Report what is configured and prove the credentials actually work.
//
//   node web/backend/src/check-config.js
// ====================================================================================

"use strict";

const {config, describe} = require("./config");
const {getStore} = require("./data/store");
const {getAuth} = require("./firebase/admin");

async function main() {
	console.log(describe());
	console.log("");

	const store = getStore();
	console.log("store              " + store.kind);

	if (!config.firebase.configured) {
		console.log("");
		console.log("Firebase is not set up yet. The arena still runs: data lives in memory");
		console.log("and every request is treated as one local developer.");
		console.log("To connect a real project, follow docs/FIREBASE_SETUP.md.");
		return;
	}

	// Say which project, so it is obvious when the wrong key is in place.
	const {getApp} = require("./firebase/admin");
	const projectId = getApp().options.projectId;
	console.log("project            " + projectId);
	console.log("");

	// Configured is not the same as working. Touch both services.
	process.stdout.write("firestore          ");
	try {
		await store.listMatches({limit: 1});
		console.log("reachable");
	} catch (error) {
		console.log("FAILED - " + error.message);
		process.exitCode = 1;
	}

	process.stdout.write("auth               ");
	try {
		await getAuth().listUsers(1);
		console.log("reachable");
	} catch (error) {
		console.log("FAILED - " + error.message);
		process.exitCode = 1;
	}
}

main().catch((error) => {
	// A setup mistake deserves an instruction, not a stack trace.
	if (error.name === "FirebaseConfigError") {
		console.error("");
		console.error(error.message);
	} else {
		console.error(error);
	}
	process.exit(1);
});
