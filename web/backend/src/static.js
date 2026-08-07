// ====================================================================================
// A small static file server for the Observer and its assets.
//
// Replaced by nginx in production; this exists so the arena can be run with
// nothing but Node during development.
// ====================================================================================

"use strict";

const fs = require("fs");
const http = require("http");
const path = require("path");

const TYPES = {
	".html": "text/html; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".png": "image/png",
	".jpg": "image/jpeg",
	".mp3": "audio/mpeg",
	".ttf": "font/ttf",
	".woff": "font/woff",
	// Replay files are UTF-8 text and the Observer reads them with XHR as a
	// string, not as bytes. Serving them as octet-stream makes the browser
	// decode them wrongly and the replay breaks in a way that is very hard to
	// debug. See docs/PROTOCOL.md.
	".glr": "text/plain; charset=utf-8"
};

function createStaticServer(rootDir) {
	return http.createServer((req, res) => {
		const requested = decodeURIComponent(req.url.split("?")[0]);
		const target = path.join(rootDir, requested);

		// Never serve outside the root, whatever the URL contains.
		if (!target.startsWith(rootDir)) {
			res.writeHead(403);
			res.end("Forbidden");
			return;
		}

		fs.stat(target, (err, stat) => {
			if (err || stat.isDirectory()) {
				res.writeHead(404, {"Content-Type": "text/plain; charset=utf-8"});
				res.end("Not found: " + requested);
				return;
			}

			res.writeHead(200, {
				"Content-Type": TYPES[path.extname(target).toLowerCase()] || "application/octet-stream",
				"Content-Length": stat.size
			});
			fs.createReadStream(target).pipe(res);
		});
	});
}

module.exports = {createStaticServer, TYPES};
