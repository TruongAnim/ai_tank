// ====================================================================================
// Run one match and let a browser watch it live.
//
//   node web/backend/src/dev-arena.js [bot1] [bot2]
//
// Then open:
//   http://127.0.0.1:8080/Observer/watch.html?match=demo&relay=8081
//
// This is the end-to-end proof that the judge, the relay and the Observer fit
// together. The real backend replaces the hard-coded match id with one per
// challenge, but everything below stays the same.
// ====================================================================================

"use strict";

const path = require("path");

const {runMatch, MatchError} = require("./judge/runMatch");
const {attachSpectator} = require("./live/spectator");
const {Relay} = require("./live/relay");
const {createStaticServer} = require("./static");

const REPO_ROOT = path.resolve(__dirname, "../../..");

const STATIC_PORT = 8080;
const RELAY_PORT = 8081;
const GAME_PORT = 3110;
const MATCH_ID = "demo";

async function main() {
	const bot1 = path.resolve(process.argv[2] || path.join(REPO_ROOT, "Bots/Python/Client.py"));
	const bot2 = path.resolve(process.argv[3] || path.join(REPO_ROOT, "Bots/Javascript/Client.js"));
	const replayPath = path.join(REPO_ROOT, "Server/Replay/Live.glr");

	const statics = createStaticServer(REPO_ROOT);
	await new Promise((resolve) => statics.listen(STATIC_PORT, "127.0.0.1", resolve));

	const relay = new Relay();
	await relay.listen(RELAY_PORT);

	const stream = relay.openStream(MATCH_ID);

	console.log("TEAM_1  " + path.relative(REPO_ROOT, bot1));
	console.log("TEAM_2  " + path.relative(REPO_ROOT, bot2));
	console.log("");
	console.log("Watch:  http://127.0.0.1:" + STATIC_PORT + "/Observer/watch.html?match=" + MATCH_ID + "&relay=" + RELAY_PORT);
	console.log("");

	const report = setInterval(() => {
		const s = stream.stats;
		console.log("  packets " + s.packets + "   viewers " + s.viewers);
	}, 5000);
	report.unref();

	let spectator = null;
	try {
		const summary = await runMatch({
			bot1,
			bot2,
			replayPath,
			port: GAME_PORT,
			onServerReady: async (port) => {
				spectator = await attachSpectator({port, stream});
			}
		});

		console.log("");
		console.log("Result  " + summary.result + "  after " + summary.seconds + "s");
		console.log("Packets relayed: " + stream.stats.packets);
		console.log("Replay: " + replayPath);
		console.log("");
		console.log("Still watchable for 5 minutes at the same URL, then use:");
		console.log("  http://127.0.0.1:" + STATIC_PORT + "/Observer/watch.html?replay=/Server/Replay/Live.glr");
	} catch (error) {
		if (error instanceof MatchError) {
			console.error("Match failed (" + error.reason + "): " + error.message);
		} else {
			console.error(error);
		}
	} finally {
		clearInterval(report);
		if (spectator) spectator.close();
		relay.closeStream(MATCH_ID);
	}

	// Keep serving so the replay stays viewable.
	console.log("");
	console.log("Serving. Ctrl-C to stop.");
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
