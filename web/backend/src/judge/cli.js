// ====================================================================================
// Run one match through the judge, from the command line.
//
//   node web/backend/src/judge/cli.js <bot1> <bot2> [replayPath] [port]
//
// This exists to exercise the judge without a web server in front of it.
// ====================================================================================

"use strict";

const path = require("path");
const {runMatch, MatchError} = require("./runMatch");

const [, , bot1, bot2, replayPath, port] = process.argv;

if (!bot1 || !bot2) {
	console.error("Usage: node web/backend/src/judge/cli.js <bot1> <bot2> [replayPath] [port]");
	process.exit(2);
}

const options = {
	bot1: path.resolve(bot1),
	bot2: path.resolve(bot2),
	replayPath: path.resolve(replayPath || "Server/Replay/Judge.glr"),
	port: parseInt(port || "3100", 10)
};

const startedAt = Date.now();

runMatch(options).then((summary) => {
	console.log(JSON.stringify({
		result: summary.result,
		gameSeconds: summary.seconds,
		wallSeconds: (Date.now() - startedAt) / 1000,
		basesAlive: summary.basesAlive,
		tanksAlive: summary.tanksAlive,
		replay: options.replayPath
	}, null, 2));
}).catch((error) => {
	if (error instanceof MatchError) {
		console.error(JSON.stringify({error: error.reason, message: error.message}, null, 2));
	} else {
		console.error(error);
	}
	process.exit(1);
});
