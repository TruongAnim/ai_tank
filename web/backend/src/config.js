// ====================================================================================
// Configuration.
//
// Values come from the environment, and from web/backend/.env if it exists.
// That file holds credentials and is git-ignored - see docs/FIREBASE_SETUP.md.
// ====================================================================================

"use strict";

const fs = require("fs");
const path = require("path");

const BACKEND_ROOT = path.resolve(__dirname, "..");
const REPO_ROOT = path.resolve(BACKEND_ROOT, "../..");

/**
 * Read a .env style file. Deliberately tiny: KEY=VALUE per line, # for
 * comments, surrounding quotes stripped. Not worth a dependency.
 */
function loadEnvFile(file) {
	if (!fs.existsSync(file)) return;

	for (const rawLine of fs.readFileSync(file, "utf8").split("\n")) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;

		const eq = line.indexOf("=");
		if (eq === -1) continue;

		const key = line.slice(0, eq).trim();
		let value = line.slice(eq + 1).trim();
		if ((value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		// A real environment variable always wins over the file.
		if (!(key in process.env)) {
			process.env[key] = value;
		}
	}
}

loadEnvFile(path.join(BACKEND_ROOT, ".env"));

const serviceAccountPath = process.env.FIREBASE_SERVICE_ACCOUNT
	? path.resolve(BACKEND_ROOT, process.env.FIREBASE_SERVICE_ACCOUNT)
	: null;

const config = {
	repoRoot: REPO_ROOT,
	backendRoot: BACKEND_ROOT,

	httpPort: parseInt(process.env.PORT || "8080", 10),
	relayPort: parseInt(process.env.RELAY_PORT || "8081", 10),

	// Which port a browser should use to reach the relay.
	//
	// In development that is the relay's own port. In production nginx proxies
	// the relay onto the site's own origin so it is covered by the same TLS
	// certificate, and RELAY_PUBLIC_PORT is set empty to say "same origin" -
	// connecting to wss://example.com:8081 would fail, because nothing is
	// terminating TLS on that port.
	get relayPublicPort() {
		if (process.env.RELAY_PUBLIC_PORT === undefined) return this.relayPort;
		const value = process.env.RELAY_PUBLIC_PORT.trim();
		return value === "" ? null : parseInt(value, 10);
	},

	// Where uploaded bots and replays live on this machine.
	botDir: path.resolve(BACKEND_ROOT, process.env.BOT_DIR || "../../data/bots"),
	replayDir: path.resolve(BACKEND_ROOT, process.env.REPLAY_DIR || "../../data/replays"),

	// Match slots. Measured: five concurrent matches cost about 7% of one core
	// and 600 MB, so this is a policy choice, not a hardware limit.
	//
	// This is the HARD capacity: it sizes the port pool and the number of
	// matches the queue will run at once. The limit players actually bump into
	// is the one in the settings document, which can be changed without a
	// restart - see data/settings.js. Keep that one at or below this.
	maxConcurrentMatches: parseInt(process.env.MAX_CONCURRENT_MATCHES || "5", 10),
	gamePortStart: parseInt(process.env.GAME_PORT_START || "3100", 10),

	// Fallback for the settings document, used before it exists and whenever
	// Firestore is not configured at all.
	maxBotsPerUser: parseInt(process.env.MAX_BOTS_PER_USER || "5", 10),

	firebase: {
		projectId: process.env.FIREBASE_PROJECT_ID || null,
		serviceAccountPath,
		// Everything works without Firebase, on an in-memory store and with
		// authentication stubbed out, so the arena can be developed before the
		// console setup is finished.
		get configured() {
			return Boolean(serviceAccountPath && fs.existsSync(serviceAccountPath));
		}
	},

	// With no Firebase project, requests are attributed to this fake user.
	devUser: {
		uid: "dev-user",
		displayName: "Local Developer",
		photoURL: null
	}
};

/** A human readable summary of what is and is not set up. */
function describe() {
	const lines = [];
	lines.push("http port          " + config.httpPort);
	lines.push("relay port         " + config.relayPort);
	lines.push("match slots        " + config.maxConcurrentMatches);
	lines.push("bot dir            " + config.botDir);
	lines.push("replay dir         " + config.replayDir);
	if (config.firebase.configured) {
		// The project id itself is printed by check-config, once the service
		// account has actually been parsed.
		lines.push("firebase           " + config.firebase.serviceAccountPath);
	} else if (config.firebase.serviceAccountPath) {
		lines.push("firebase           NOT READY - no file at " + config.firebase.serviceAccountPath);
	} else {
		lines.push("firebase           not configured, using the in-memory store");
		lines.push("                   see docs/FIREBASE_SETUP.md");
	}
	return lines.join("\n");
}

module.exports = {config, describe};
