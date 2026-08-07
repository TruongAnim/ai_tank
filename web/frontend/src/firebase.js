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
	getAuth, GoogleAuthProvider, signInWithPopup, signOut as fbSignOut, onAuthStateChanged,
	createUserWithEmailAndPassword, signInWithEmailAndPassword, updateProfile
} from "firebase/auth";
import {getFirestore} from "firebase/firestore";
import {ref} from "vue";

const firebaseConfig = {
	apiKey: "AIzaSyAB6hXTrPuNmfxql-cciQaDcIa2FTDmLNY",
	authDomain: "ai-tank-1ba20.firebaseapp.com",
	projectId: "ai-tank-1ba20",
	storageBucket: "ai-tank-1ba20.firebasestorage.app",
	messagingSenderId: "269769262298",
	appId: "1:269769262298:web:a2c6592d743ac036ecd1e3"
};

const app = initializeApp(firebaseConfig);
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

export function signInWithGoogle() {
	return signInWithPopup(auth, new GoogleAuthProvider());
}

/**
 * Email and password, with no verification step.
 *
 * Firebase does not require a verified email to sign in - emailVerified is
 * just a flag, and nothing here reads it. That makes throwaway accounts easy,
 * which is the point, but it also means anyone who reaches the site can create
 * one. See docs/FIREBASE_SETUP.md.
 */
export async function signUpWithEmail(email, password, displayName) {
	const credential = await createUserWithEmailAndPassword(auth, email, password);
	const name = (displayName || "").trim() || email.split("@")[0];
	await updateProfile(credential.user, {displayName: name});
	// The reactive user was captured before the profile was set.
	currentUser.value = auth.currentUser;
	return credential.user;
}

export function signInWithEmail(email, password) {
	return signInWithEmailAndPassword(auth, email, password);
}

export function signOut() {
	if (devUser.value) {
		devUser.value = null;
		currentUser.value = null;
		try { localStorage.removeItem("ai-tank-dev-session"); } catch (err) { /* ignore */ }
		return Promise.resolve();
	}
	return fbSignOut(auth);
}

/** Firebase error codes are not sentences. Turn them into ones. */
export function describeAuthError(error) {
	switch (error && error.code) {
		case "auth/invalid-email": return "That does not look like an email address.";
		case "auth/missing-password": return "Enter a password.";
		case "auth/weak-password": return "Use at least 6 characters.";
		case "auth/email-already-in-use": return "That email already has an account. Sign in instead.";
		case "auth/invalid-credential":
		case "auth/wrong-password":
		case "auth/user-not-found": return "Wrong email or password.";
		case "auth/too-many-requests": return "Too many attempts. Wait a moment.";
		case "auth/operation-not-allowed":
			return "Email sign-in is not enabled on this Firebase project yet.";
		case "auth/popup-closed-by-user": return "";
		default: return (error && error.message) || "Sign-in failed.";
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
