// ====================================================================================
// Judge tests, plain Node, no framework.
//
//   node web/backend/test/judge.test.js
//
// The happy path is the easy one. What matters for a service is that a match
// which goes wrong still cleans up after itself: a leaked bot process holds a
// match slot forever, and five leaks take the whole arena down.
// ====================================================================================

"use strict";

const {execSync} = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const {runMatch, MatchError} = require("../src/judge/runMatch");

const REPO_ROOT = path.resolve(__dirname, "../../..");
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "judge-test-"));

let failures = 0;

function check(name, condition, detail) {
	if (condition) {
		console.log("  ok    " + name);
	} else {
		failures++;
		console.log("  FAIL  " + name + (detail ? " -> " + detail : ""));
	}
}

/** How many match processes are alive on this port right now. */
function matchProcessCount(port) {
	try {
		const out = execSync(
			"pgrep -f '\\-p " + port + "' | wc -l",
			{encoding: "utf8"}
		);
		return parseInt(out.trim(), 10);
	} catch (err) {
		return 0;
	}
}

async function expectFailure(name, options, expectedReason) {
	try {
		await runMatch(options);
		check(name, false, "expected it to throw " + expectedReason);
	} catch (error) {
		if (error instanceof MatchError) {
			check(name, error.reason === expectedReason, "got reason '" + error.reason + "'");
		} else {
			check(name, false, "threw " + error.name + ": " + error.message);
		}
	}
}

async function main() {
	console.log("judge");

	await expectFailure("missing bot file is reported, not crashed on", {
		bot1: path.join(TMP, "nope.py"),
		bot2: path.join(REPO_ROOT, "Bots/Javascript/Client.js"),
		replayPath: path.join(TMP, "a.glr"),
		port: 3151
	}, "bot_missing");

	const textFile = path.join(TMP, "bot.txt");
	fs.writeFileSync(textFile, "not a bot");
	await expectFailure("unsupported language is rejected", {
		bot1: textFile,
		bot2: path.join(REPO_ROOT, "Bots/Javascript/Client.js"),
		replayPath: path.join(TMP, "b.glr"),
		port: 3152
	}, "bot_unsupported");

	// A real match, cut short. This is the case that leaks processes if
	// killTree is wrong: both bots are alive and mid-match when we give up.
	const PORT = 3153;
	const before = matchProcessCount(PORT);
	await expectFailure("a match that overruns is killed", {
		bot1: path.join(REPO_ROOT, "Bots/Python/Client.py"),
		bot2: path.join(REPO_ROOT, "Bots/Javascript/Client.js"),
		replayPath: path.join(TMP, "c.glr"),
		port: PORT,
		timeoutMs: 6000
	}, "timeout");

	// Give the kernel a moment to reap them.
	await new Promise((resolve) => setTimeout(resolve, 1500));
	const after = matchProcessCount(PORT);
	check("no processes survive the kill", after <= before,
		before + " before, " + after + " after");

	fs.rmSync(TMP, {recursive: true, force: true});

	console.log("");
	if (failures > 0) {
		console.log("FAILED: " + failures + " check(s)");
		process.exit(1);
	}
	console.log("All checks passed.");
}

main().catch((error) => {
	console.error(error);
	process.exit(1);
});
