// ====================================================================================
// The arena backend.
//
//   npm start
//
// One process serves the API, the static Observer, the replay files and the
// spectator relay. Matches themselves are separate child processes, so a bot
// that misbehaves cannot touch this one.
// ====================================================================================

"use strict";

const express = require("express");
const fs = require("fs");
const path = require("path");

const {config, describe} = require("./config");
const {getStore} = require("./data/store");
const {createRouter} = require("./api/routes");
const {Relay} = require("./live/relay");
const {MatchQueue} = require("./queue/matchQueue");
const {killAllMatches} = require("./judge/runMatch");
const {TYPES} = require("./static");

async function main() {
	console.log(describe());
	console.log("");

	fs.mkdirSync(config.botDir, {recursive: true});
	fs.mkdirSync(config.replayDir, {recursive: true});

	const store = getStore();
	const relay = new Relay();
	const queue = new MatchQueue({store, relay});

	await relay.listen(config.relayPort);
	await queue.reconcileOnBoot();

	const app = express();

	// The Vue dev server runs on another port, and spectators may come from
	// anywhere. Reads are public and writes are checked by ID token, so the
	// origin is not what protects anything here.
	app.use((req, res, next) => {
		res.setHeader("Access-Control-Allow-Origin", "*");
		res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
		res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
		if (req.method === "OPTIONS") return res.sendStatus(204);
		next();
	});

	app.use("/api", createRouter({store, queue, relay}));

	// Replays. The Observer reads these with XHR as a string, so the charset
	// has to be right or every coordinate decodes to garbage.
	app.use("/replays", express.static(config.replayDir, {
		setHeaders: (res) => res.setHeader("Content-Type", TYPES[".glr"])
	}));

	// The Observer itself, served straight out of the repo.
	app.use("/Observer", express.static(path.join(config.repoRoot, "Observer")));

	// The built Vue app, when there is one.
	const frontendDist = path.join(config.repoRoot, "web/frontend/dist");
	if (fs.existsSync(frontendDist)) {
		app.use(express.static(frontendDist));
		app.get(/^(?!\/api|\/replays|\/Observer).*/, (req, res) => {
			res.sendFile(path.join(frontendDist, "index.html"));
		});
	}

	// Bots are spawned detached so they outlive a hiccup in this process. That
	// also means a plain kill leaves them running, so shut them down on the way
	// out or every restart leaks a game server and two bots per live match.
	let shuttingDown = false;
	for (const signal of ["SIGINT", "SIGTERM"]) {
		process.on(signal, () => {
			if (shuttingDown) return;
			shuttingDown = true;
			const killed = killAllMatches();
			console.log("");
			console.log("Shutting down" + (killed ? ", stopped " + killed + " match process(es)" : ""));
			relay.close();
			process.exit(0);
		});
	}

	app.listen(config.httpPort, () => {
		console.log("");
		console.log("api      http://127.0.0.1:" + config.httpPort + "/api/health");
		console.log("relay    ws://127.0.0.1:" + config.relayPort + "/watch/<matchId>");
		console.log("observer http://127.0.0.1:" + config.httpPort + "/Observer/watch.html?match=<matchId>&relay=" + config.relayPort);
		if (!fs.existsSync(frontendDist)) {
			console.log("");
			console.log("No frontend build found. Run the Vue dev server, or build it into");
			console.log("web/frontend/dist to have this process serve it.");
		}
	});
}

main().catch((error) => {
	if (error.name === "FirebaseConfigError") {
		console.error("");
		console.error(error.message);
	} else {
		console.error(error);
	}
	process.exit(1);
});
