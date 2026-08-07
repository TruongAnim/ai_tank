// ====================================================================================
// Bot templates and documentation, packaged for download.
//
// A Javascript bot is one file, but a Python bot needs the PyWS package beside
// it and the C++ template is a whole Visual Studio project, so those two are
// zipped on the fly. Nothing is written to disk: the archive streams straight
// to the response.
// ====================================================================================

"use strict";

// archiver 8 exports ready-made classes instead of a factory function:
// ZipArchive already is the archiver, wired to the zip module.
const {ZipArchive} = require("archiver");
const express = require("express");
const fs = require("fs");
const path = require("path");

const {config} = require("../config");

const REPO = config.repoRoot;

/**
 * What can be downloaded, and how each one is assembled.
 *
 * "file" sends one file as-is. "zip" sends a directory tree, optionally with
 * extra entries pulled in from elsewhere in the repo.
 */
const DOWNLOADS = {
	"javascript-bot": {
		kind: "file",
		source: "Bots/Javascript/Client.js",
		filename: "Client.js",
		label: "Javascript bot template",
		note: "One file. Needs Node.js."
	},
	"python-bot": {
		kind: "zip",
		filename: "ai-tank-python-bot.zip",
		label: "Python bot template",
		note: "Client.py plus the PyWS WebSocket client it imports.",
		entries: [
			{from: "Bots/Python/Client.py", to: "Client.py"},
			{from: "Bots/Python/PyWS", to: "PyWS"}
		]
	},
	"cpp-template": {
		kind: "zip",
		filename: "ai-tank-cpp-template.zip",
		label: "C++ project template",
		note: "The whole Visual Studio project. Build it yourself into an .exe.",
		entries: [
			{from: "Bots/C++/C++Template", to: "C++Template"}
		]
	},
	"game-rules-doc": {
		kind: "file",
		source: "docs/Website guide.doc",
		filename: "AI-Tank-guide.doc",
		label: "Original contest handout",
		note: "The rules document the game shipped with."
	}
};

// Build noise that has no business in a template someone downloads.
const SKIP_DIRS = new Set([".vs", ".git", "__pycache__", "Debug", "Release", "x64", "ipch"]);
const SKIP_EXTENSIONS = [".suo", ".user", ".pyc", ".obj", ".pdb", ".ilk", ".sdf", ".opensdf"];
const SKIP_NAMES = new Set([".DS_Store", "Thumbs.db"]);

function shouldSkip(name, isDirectory) {
	if (isDirectory) return SKIP_DIRS.has(name);
	if (SKIP_NAMES.has(name)) return true;
	return SKIP_EXTENSIONS.some((ext) => name.toLowerCase().endsWith(ext));
}

/**
 * Every file under root that belongs in a download, as {absolute, relative}.
 *
 * Walking the tree by hand rather than handing archiver a glob: the rules are
 * three plain lists, and what ends up in the zip is exactly what this returns.
 */
function collectFiles(root, prefix) {
	const out = [];

	const walk = (dir, rel) => {
		for (const entry of fs.readdirSync(dir, {withFileTypes: true})) {
			if (shouldSkip(entry.name, entry.isDirectory())) continue;

			const absolute = path.join(dir, entry.name);
			const relative = rel ? rel + "/" + entry.name : entry.name;

			if (entry.isDirectory()) {
				walk(absolute, relative);
			} else if (entry.isFile()) {
				out.push({absolute, relative});
			}
		}
	};

	walk(root, prefix);
	return out;
}

function createDownloadRouter() {
	const router = express.Router();

	// So the guide page can list what exists without hard-coding it.
	router.get("/", (req, res) => {
		res.json({
			downloads: Object.entries(DOWNLOADS).map(([id, d]) => ({
				id,
				label: d.label,
				note: d.note,
				filename: d.filename,
				url: "/api/downloads/" + id
			}))
		});
	});

	router.get("/:id", (req, res) => {
		const item = DOWNLOADS[req.params.id];
		if (!item) {
			res.status(404).json({error: "No such download."});
			return;
		}

		if (item.kind === "file") {
			const source = path.join(REPO, item.source);
			if (!fs.existsSync(source)) {
				res.status(500).json({error: "Missing from the server: " + item.source});
				return;
			}
			res.download(source, item.filename);
			return;
		}

		res.setHeader("Content-Type", "application/zip");
		res.setHeader("Content-Disposition", 'attachment; filename="' + item.filename + '"');

		const archive = new ZipArchive({zlib: {level: 9}});
		archive.on("warning", (err) => console.warn("[downloads]", err.message));
		archive.on("error", (err) => {
			console.error("[downloads]", err);
			// Headers are already out by now, so the best we can do is cut the
			// stream and let the browser report a truncated download.
			res.destroy();
		});

		archive.pipe(res);

		for (const entry of item.entries) {
			const from = path.join(REPO, entry.from);
			if (!fs.existsSync(from)) continue;

			if (fs.statSync(from).isDirectory()) {
				for (const file of collectFiles(from, entry.to)) {
					archive.file(file.absolute, {name: file.relative});
				}
			} else {
				archive.file(from, {name: entry.to});
			}
		}

		archive.finalize();
	});

	return router;
}

module.exports = {createDownloadRouter, collectFiles, DOWNLOADS};
