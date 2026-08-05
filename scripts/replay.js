// ====================================================================================
// Replay decoder CLI
//
// Usage:
//   node scripts/replay.js <file.glr>                 human readable summary
//   node scripts/replay.js <file.glr> --json          machine readable
//   node scripts/replay.js <file.glr> --field result  one value, for scripting
//
// The decoding itself lives in lib/replayDecoder.js so the judge can reuse it.
// ====================================================================================

var path = require("path");
var decoder = require(path.join(__dirname, "..", "lib", "replayDecoder"));

var file = null;
var asJson = false;
var field = null;
for (var a = 2; a < process.argv.length; a++) {
	if (process.argv[a] === "--json") asJson = true;
	else if (process.argv[a] === "--field") { field = process.argv[a + 1]; a++; }
	else file = process.argv[a];
}

if (file === null) {
	console.error("Usage: node scripts/replay.js <file.glr> [--json | --field <name>]");
	process.exit(2);
}

var summary = decoder.decodeReplayFile(file);

summary.warnings.forEach(function (w) {
	console.error("warning: " + w);
});

if (field !== null) {
	// Single value on stdout, so shell scripts never have to parse JSON.
	if (!(field in summary)) {
		console.error("No such field: " + field);
		process.exit(2);
	}
	console.log(summary[field]);
} else if (asJson) {
	console.log(JSON.stringify({
		file: summary.file,
		frames: summary.frames,
		seconds: summary.seconds,
		result: summary.result,
		basesAlive: summary.basesAlive,
		tanksAlive: summary.tanksAlive
	}));
} else {
	console.log("File    : " + summary.file);
	console.log("Frames  : " + summary.frames + "  (" + summary.seconds.toFixed(1) + "s of game time)");
	console.log("Result  : " + summary.result);
	console.log("");
	console.log("Timeline");
	summary.events.forEach(function (e) {
		console.log("  " + String(e.frame).padStart(5) + "  " + e.text);
	});
	console.log("");
	console.log("Final state");
	[1, 2].forEach(function (t) {
		console.log("  TEAM_" + t + "  bases " + JSON.stringify(summary.baseHP[t]) + "  tanks " + JSON.stringify(summary.tankHP[t]));
	});
}
