// ====================================================================================
// Relay: serve running matches to browsers.
//
// Browsers connect to ws://host:port/watch/<matchId>. The relay speaks exactly
// the game server's protocol back at them, which is why the Observer can watch
// a relayed match without a single change to its packet handling.
//
// Viewers are read-only by construction: whatever a browser sends is dropped.
// They never reach a game server, so they cannot influence a match.
// ====================================================================================

"use strict";

const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "../../../..");
const WS = require(path.join(REPO_ROOT, "NodeWS"));

const {MatchStream} = require("./matchStream");

// How long a finished match stays watchable live before viewers are sent to the
// replay file instead.
const FINISHED_STREAM_TTL_MS = 5 * 60 * 1000;

class Relay {
	constructor() {
		this.streams = new Map();
		this.server = null;
	}

	/** Create the stream for a match that is about to start. */
	openStream(matchId) {
		const stream = new MatchStream(matchId);
		this.streams.set(matchId, stream);
		return stream;
	}

	/** Mark a match finished and drop its buffer after a grace period. */
	closeStream(matchId) {
		const stream = this.streams.get(matchId);
		if (!stream) return;
		stream.end();
		setTimeout(() => {
			this.streams.delete(matchId);
		}, FINISHED_STREAM_TTL_MS).unref();
	}

	/** Is this match still watchable live, rather than only as a replay? */
	isLive(matchId) {
		const stream = this.streams.get(matchId);
		return Boolean(stream && !stream.ended);
	}

	listen(port) {
		return new Promise((resolve) => {
			this.server = WS.createServer((connection) => {
				const matchId = parseMatchId(connection.path);
				const stream = matchId ? this.streams.get(matchId) : null;

				if (!stream) {
					// No such live match. Close cleanly so the page can fall
					// back to the replay file instead of hanging on a blank
					// canvas.
					connection.close(1000, "no such live match");
					return;
				}

				stream.addViewer(connection);

				connection.on("close", () => stream.removeViewer(connection));
				connection.on("error", () => stream.removeViewer(connection));
				// Viewers are spectators. Anything they send is ignored.
				connection.on("text", () => {});
			});

			this.server.listen(port, () => resolve(port));
		});
	}

	close() {
		if (!this.server) return;

		// NodeWS.Server has no close() of its own - it wraps a net server on
		// .socket, and holds the live connections in .connections.
		for (const connection of this.server.connections.slice()) {
			try { connection.close(1000, "arena shutting down"); } catch (err) { /* already gone */ }
		}
		this.server.socket.close();
		this.server = null;
		this.streams.clear();
	}

	get stats() {
		return Array.from(this.streams.values()).map((s) => s.stats);
	}
}

/** "/watch/abc123" -> "abc123" */
function parseMatchId(requestPath) {
	if (!requestPath) return null;
	const match = /^\/watch\/([A-Za-z0-9_-]+)$/.exec(requestPath.split("?")[0]);
	return match ? match[1] : null;
}

module.exports = {Relay, parseMatchId};
