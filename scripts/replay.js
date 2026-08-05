// ====================================================================================
// Replay decoder
//
// Usage:
//   node scripts/replay.js <file.glr>                 human readable summary
//   node scripts/replay.js <file.glr> --json          machine readable
//   node scripts/replay.js <file.glr> --field result  one value, for scripting
//
// A .glr file is the exact stream of packets the server broadcast during the
// match, each frame prefixed with its length as a UInt16. Decoding it here uses
// the same rules as Server/Network.js. See docs/PROTOCOL.md.
// ====================================================================================

var fs = require("fs");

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

// The server writes the packet string with Buffer.from(str) which is UTF-8,
// so reading it back as UTF-8 restores the original 0..255 code points.
var s = fs.readFileSync(file, "utf8");

function u8(o) { return s.charCodeAt(o); }
function u16(o) { return s.charCodeAt(o) | (s.charCodeAt(o + 1) << 8); }

// Payload size of every command that can appear in a replay, in bytes.
// COMMAND_UPDATE_INVENTORY (14) is variable length and handled separately.
var PAYLOAD_LENGTH = {
	3: 1,    // UPDATE_STATE
	4: 484,  // UPDATE_MAP    22 x 22
	5: 22,   // UPDATE_TANK
	6: 19,   // UPDATE_BULLET
	7: 4,    // UPDATE_OBSTACLE
	8: 13,   // UPDATE_BASE
	12: 11,  // UPDATE_POWERUP
	13: 1,   // MATCH_RESULT
	15: 2,   // UPDATE_TIME
	17: 13   // UPDATE_STRIKE
};

var STATE_NAME = ["WAITING", "PLACEMENT", "ACTION", "SUDDEN_DEATH", "FINISHED"];
var RESULT_NAME = ["NOT_FINISH", "TEAM_1_WIN", "TEAM_2_WIN", "DRAW", "BAD_DRAW"];
var TANK_NAME = [null, "Light", "Medium", "Heavy"];

var baseHP = {1: {}, 2: {}};
var tankHP = {1: {}, 2: {}};
var tankType = {1: {}, 2: {}};
var events = [];
var result = null;
var frame = 0;
var offset = 0;

while (offset < s.length) {
	var frameLength = u16(offset);
	offset += 2;
	var frameEnd = offset + frameLength;
	frame++;

	while (offset < frameEnd) {
		var command = u8(offset);
		offset++;

		if (command === 5) {
			var tId = u8(offset), tTeam = u8(offset + 1), tType = u8(offset + 2), tHP = u16(offset + 3);
			tankType[tTeam][tId] = tType;
			if (tankHP[tTeam][tId] !== tHP) {
				if (tHP === 0) {
					events.push({frame: frame, text: "tank T" + tTeam + "#" + tId + " (" + TANK_NAME[tType] + ") destroyed"});
				}
				tankHP[tTeam][tId] = tHP;
			}
		} else if (command === 8) {
			var bId = u8(offset), bTeam = u8(offset + 1), bType = u8(offset + 2), bHP = u16(offset + 3);
			if (baseHP[bTeam][bId] !== bHP) {
				if (bHP === 0) {
					events.push({frame: frame, text: "base T" + bTeam + "#" + bId + (bType === 1 ? " (MAIN)" : " (side)") + " destroyed"});
				}
				baseHP[bTeam][bId] = bHP;
			}
		} else if (command === 3) {
			events.push({frame: frame, text: "state -> " + STATE_NAME[u8(offset)]});
		} else if (command === 13) {
			result = RESULT_NAME[u8(offset)];
			events.push({frame: frame, text: "RESULT -> " + result});
		}

		if (command === 14) {
			// Variable length: count + items, twice
			var n1 = u8(offset);
			var p = offset + 1 + n1;
			var n2 = u8(p);
			offset = p + 1 + n2;
			continue;
		}

		if (PAYLOAD_LENGTH[command] === undefined) {
			console.error("Unknown command id " + command + " at frame " + frame + " - file may be truncated");
			offset = frameEnd;
			break;
		}
		offset += PAYLOAD_LENGTH[command];
	}

	offset = frameEnd;
}

function countAlive(map) {
	var n = 0;
	for (var k in map) { if (map[k] > 0) n++; }
	return n;
}

var summary = {
	file: file,
	frames: frame,
	seconds: frame / 10,
	result: result === null ? "UNKNOWN" : result,
	basesAlive: {team1: countAlive(baseHP[1]), team2: countAlive(baseHP[2])},
	tanksAlive: {team1: countAlive(tankHP[1]), team2: countAlive(tankHP[2])}
};

if (field !== null) {
	// Single value on stdout, so shell scripts never have to parse JSON.
	if (!(field in summary)) {
		console.error("No such field: " + field);
		process.exit(2);
	}
	console.log(summary[field]);
} else if (asJson) {
	console.log(JSON.stringify(summary));
} else {
	console.log("File    : " + file);
	console.log("Frames  : " + frame + "  (" + (frame / 10).toFixed(1) + "s of game time)");
	console.log("Result  : " + (result === null ? "none recorded" : result));
	console.log("");
	console.log("Timeline");
	events.forEach(function (e) {
		console.log("  " + String(e.frame).padStart(5) + "  " + e.text);
	});
	console.log("");
	console.log("Final state");
	[1, 2].forEach(function (t) {
		console.log("  TEAM_" + t + "  bases " + JSON.stringify(baseHP[t]) + "  tanks " + JSON.stringify(tankHP[t]));
	});
}
