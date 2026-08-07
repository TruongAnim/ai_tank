// ====================================================================================
// The packet stream of one running match.
//
// The Observer builds its timeline from the packets it receives, one anchor per
// packet, and plays it back at 100ms per packet clamped to whatever has arrived
// (see Observer/Source/State/GSActionPhase.js). Live and replay are the same
// code path there.
//
// So a spectator joining at second 90 does not need a state snapshot: give them
// every packet from the start of the match and then the live tail, and the
// Observer plays from the beginning, catches up, and can even scrub backwards
// through a match that is still running.
// ====================================================================================

"use strict";

// A 150 second match is about 1500 packets / 500 KB. Cap well above that so a
// runaway server cannot eat memory, but never in normal play.
const MAX_PACKETS = 5000;

class MatchStream {
	constructor(matchId) {
		this.matchId = matchId;
		this.packets = [];
		this.viewers = new Set();
		this.ended = false;
		this.truncated = false;
	}

	/**
	 * A packet arrived from the game server. Remember it and fan it out.
	 *
	 * Packets must stay separate frames: the Observer counts one timeline step
	 * per message, so concatenating two packets would collapse them into a
	 * single instant and break the playback speed.
	 */
	push(packet) {
		if (this.packets.length < MAX_PACKETS) {
			this.packets.push(packet);
		} else {
			this.truncated = true;
		}

		for (const viewer of this.viewers) {
			this.sendTo(viewer, packet);
		}
	}

	/** Attach a viewer and replay everything that happened so far. */
	addViewer(connection) {
		for (const packet of this.packets) {
			this.sendTo(connection, packet);
		}
		// A finished match still keeps its viewers: someone who joined late is
		// probably still watching the early part of the timeline.
		if (!this.ended) {
			this.viewers.add(connection);
		}
	}

	removeViewer(connection) {
		this.viewers.delete(connection);
	}

	end() {
		this.ended = true;
		this.viewers.clear();
	}

	sendTo(connection, packet) {
		try {
			connection.sendText(packet);
		} catch (err) {
			this.viewers.delete(connection);
		}
	}

	get stats() {
		return {
			matchId: this.matchId,
			packets: this.packets.length,
			viewers: this.viewers.size,
			ended: this.ended,
			truncated: this.truncated
		};
	}
}

module.exports = {MatchStream, MAX_PACKETS};
