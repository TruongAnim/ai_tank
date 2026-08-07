// ====================================================================================
// Loopback ports for running matches.
//
// One game server per match, one port each. These listen on 127.0.0.1 only and
// are never exposed publicly - browsers reach the relay, never a game server.
// ====================================================================================

"use strict";

class PortPool {
	constructor(start, size) {
		this.free = [];
		for (let i = 0; i < size; i++) {
			this.free.push(start + i);
		}
		this.taken = new Set();
	}

	take() {
		const port = this.free.shift();
		if (port === undefined) return null;
		this.taken.add(port);
		return port;
	}

	release(port) {
		if (this.taken.delete(port)) {
			this.free.push(port);
		}
	}

	get available() {
		return this.free.length;
	}
}

module.exports = {PortPool};
