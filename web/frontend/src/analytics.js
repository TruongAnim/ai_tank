// ====================================================================================
// Google Analytics, through Firebase.
//
//   track("bot_upload", {language: "py"})
//   trackError("upload", err)
//
// Two rules this file exists to keep:
//
//   Analytics must never break the arena. Every call is wrapped, and if
//   analytics cannot start - an unsupported browser, a blocker, no cookies -
//   the calls turn into nothing rather than throwing into a click handler.
//
//   Events fired during start-up must not be lost. isSupported() is async, so
//   the first page_view and a fast sign-in both happen before analytics
//   exists; they queue and go out once it does.
//
// No user_id is sent. Knowing WHICH friend uploaded a bot is not worth handing
// Google an identifier tied to a real person - the counts are the useful part.
// If you ever do want it: setUserId(analytics, uid) on sign-in.
// ====================================================================================

import {getAnalytics, isSupported, logEvent} from "firebase/analytics";
import {app} from "./firebase";

let analytics = null;
let settled = false;
const queued = [];

// Local runs still send real events - what gets tested has to be what runs -
// but they also print, so you can see an event fired without digging through
// the network tab or waiting for GA to catch up.
const verbose = typeof location !== "undefined" &&
	(location.hostname === "localhost" || location.hostname === "127.0.0.1");

isSupported()
	.then((ok) => {
		if (ok) analytics = getAnalytics(app);
		settled = true;
		flush();
	})
	.catch(() => {
		// Analytics is unavailable. Drop whatever queued up and stop caring.
		settled = true;
		queued.length = 0;
	});

function flush() {
	const pending = queued.splice(0, queued.length);
	if (!analytics) return;
	for (const [name, params] of pending) send(name, params);
}

function send(name, params) {
	try {
		logEvent(analytics, name, params);
	} catch (err) {
		// An analytics failure is not worth surfacing anywhere.
	}
}

/**
 * Record one event.
 *
 * @param {string} name    GA4 event name: lower_snake_case, and prefer the
 *                         reserved ones where they fit ("login", "exception").
 * @param {object} [params]
 */
export function track(name, params = {}) {
	if (verbose) console.log("[analytics]", name, params);
	if (!settled) {
		// Bounded, so a broken analytics load cannot grow this forever.
		if (queued.length < 50) queued.push([name, params]);
		return;
	}
	if (analytics) send(name, params);
}

/**
 * Record something that went wrong.
 *
 * `where` is what the user was trying to do, not a stack location - the point
 * is to be able to read the report and know which part of the arena is
 * failing people.
 */
export function trackError(where, error) {
	const description = where + ": " + ((error && error.message) || String(error));
	track("exception", {
		// GA4 truncates long parameter values; keep it to the useful part.
		description: description.slice(0, 200),
		fatal: false
	});
}

/**
 * Catch what no handler caught.
 *
 * Errors that reach here are the ones nobody was watching for, which makes
 * them the most valuable and the easiest to never find out about.
 */
export function installGlobalErrorTracking() {
	window.addEventListener("error", (event) => {
		trackError("uncaught", event.error || event.message);
	});
	window.addEventListener("unhandledrejection", (event) => {
		trackError("unhandled_rejection", event.reason);
	});
}

/**
 * A page view for a router navigation.
 *
 * Firebase sends one page_view on load and never again: this is a single page
 * app, so every route change after that is invisible unless it is reported.
 */
export function trackPageView(path, title) {
	track("page_view", {page_path: path, page_title: title || document.title});
}
