// ====================================================================================
// Firebase, browser side.
//
// This config is NOT a secret. It identifies the project to the browser and
// ends up in the bundle either way - the security rules are what protect the
// data, which is why every collection is world readable and client writable by
// nobody. See docs/FIREBASE_SETUP.md.
// ====================================================================================

import {initializeApp} from "firebase/app";
import {
	getAuth, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut, onAuthStateChanged
} from "firebase/auth";
import {getFirestore} from "firebase/firestore";
import {ref} from "vue";

const firebaseConfig = {
	apiKey: "AIzaSyAB6hXTrPuNmfxql-cciQaDcIa2FTDmLNY",
	authDomain: "ai-tank-1ba20.firebaseapp.com",
	projectId: "ai-tank-1ba20",
	storageBucket: "ai-tank-1ba20.firebasestorage.app",
	messagingSenderId: "269769262298",
	appId: "1:269769262298:web:a2c6592d743ac036ecd1e3",
	// Analytics does nothing at all without this one, and fails silently -
	// getAnalytics succeeds and every event goes nowhere. See analytics.js.
	measurementId: "G-174RWEQXJT"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/** The signed-in user, or null. Reactive, so views can just read it. */
export const currentUser = ref(null);
/** False until Firebase has told us whether anyone is signed in. */
export const authReady = ref(false);
/** Set when running against a backend that has no Firebase project. */
export const devUser = ref(null);

onAuthStateChanged(auth, (user) => {
	// Firebase reports "nobody is signed in" on load, which must not wipe out a
	// developer session that never involved Firebase in the first place.
	if (devUser.value && !user) {
		authReady.value = true;
		return;
	}
	currentUser.value = user;
	authReady.value = true;
});

/**
 * Google is the only real sign-in.
 *
 * Email and password was tried and removed: it adds an account store to look
 * after, and it lets anyone who finds the site create an account. Google gives
 * a name and an avatar for free, which the profile pages want anyway.
 */
export function signInWithGoogle() {
	return signInWithPopup(auth, new GoogleAuthProvider());
}

export function signOut() {
	if (devUser.value) {
		devUser.value = null;
		currentUser.value = null;
		try { localStorage.removeItem(DEV_SESSION_KEY); } catch (err) { /* ignore */ }
		return Promise.resolve();
	}
	return fbSignOut(auth);
}

/** Firebase error codes are not sentences. Turn them into ones. */
export function describeAuthError(error) {
	switch (error && error.code) {
		// Closing the popup is a decision, not a failure.
		case "auth/popup-closed-by-user":
		case "auth/cancelled-popup-request":
			return "";
		case "auth/popup-blocked":
			return "Your browser blocked the sign-in popup. Allow popups for this site.";
		case "auth/unauthorized-domain":
			return "This domain is not in the Firebase authorised list yet.";
		case "auth/operation-not-allowed":
			return "Google sign-in is not enabled on this Firebase project yet.";
		case "auth/network-request-failed":
			return "Network problem. Try again.";
		default:
			return (error && error.message) || "Sign-in failed.";
	}
}

// ------------------------------------------------------------------ dev mode
//
// When the backend has no Firebase project it accepts unauthenticated writes
// and attributes them to one local developer. There is no sign-in that could
// work in that state, so the frontend offers the same shortcut rather than a
// button that cannot do anything.

const DEV_SESSION_KEY = "ai-tank-dev-session";

export function signInAsDeveloper() {
	devUser.value = {uid: "dev-user", displayName: "Local Developer", photoURL: null};
	currentUser.value = devUser.value;
	authReady.value = true;
	// Survive a reload, otherwise every navigation signs you back out - which
	// makes the shortcut useless for the testing it exists for.
	try {
		localStorage.setItem(DEV_SESSION_KEY, "1");
	} catch (err) { /* private browsing */ }
}

/** Restore a developer session. Called only when the backend reports dev mode. */
export function restoreDeveloperSession() {
	try {
		if (localStorage.getItem(DEV_SESSION_KEY) === "1") signInAsDeveloper();
	} catch (err) { /* private browsing */ }
}

/** The bearer token for API calls, or null when signed out or in dev mode. */
export async function idToken() {
	if (devUser.value) return null;
	if (!auth.currentUser) return null;
	return auth.currentUser.getIdToken();
}
