// ====================================================================================
// Spectator: watch a running game server from the outside.
//
// The game server broadcasts every update to every connected socket, so a
// plain WebSocket client that stays quiet receives the whole match.
// ====================================================================================

"use strict";

const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const WS = require(path.join(REPO_ROOT, "NodeWS"));

/**
 * Connect to a running game server and feed every packet to a MatchStream.
 *
 * The spectator deliberately sends nothing at all. Sending COMMAND_SEND_KEY
 * would ask the server for a private full sync, but the key check in
 * Game.OnCommand assigns a player slot to whoever sends a matching key - so a
 * spectator that guessed a player's key would take over that player's team.
 * Staying silent removes that risk entirely, and the match-start full sync is
 * broadcast to everyone anyway.
 *
 * @param {object} options
 * @param {number} options.port    the game server's loopback port
 * @param {MatchStream} options.stream
 * @returns {Promise<object>} a handle with close()
 */
function attachSpectator(options) {
	const {port, stream} = options;

	return new Promise((resolve, reject) => {
		let settled = false;

		const socket = WS.connect("ws://127.0.0.1:" + port, {}, () => {
			settled = true;
			resolve({
				close() {
					try { socket.close(); } catch (err) { /* already gone */ }
				}
			});
		});

		socket.on("text", (packet) => {
			stream.push(packet);
		});

		socket.on("error", (error) => {
			if (!settled) {
				settled = true;
				reject(new Error("Spectator could not attach to port " + port + ": " + error.message));
			}
			// After the match this fires as the server tears down. Not an error.
		});

		socket.on("close", () => {
			stream.end();
		});
	});
}

module.exports = {attachSpectator};
