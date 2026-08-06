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
	appId: "1:269769262298:web:a2c6592d743ac036ecd1e3"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

/** The signed-in user, or null. Reactive, so views can just read it. */
export const currentUser = ref(null);
/** False until Firebase has told us whether anyone is signed in. */
export const authReady = ref(false);

onAuthStateChanged(auth, (user) => {
	currentUser.value = user;
	authReady.value = true;
});

export function signIn() {
	return signInWithPopup(auth, new GoogleAuthProvider());
}

export function signOut() {
	return fbSignOut(auth);
}

/** The bearer token for API calls, or null when signed out. */
export async function idToken() {
	if (!auth.currentUser) return null;
	return auth.currentUser.getIdToken();
}
