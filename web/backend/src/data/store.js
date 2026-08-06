// ====================================================================================
// Pick a store.
//
// Firestore when a service account is present, otherwise an in-memory one so
// the arena still runs. Everything above this line uses the same interface.
// ====================================================================================

"use strict";

const {config} = require("../config");
const {getDb} = require("../firebase/admin");
const {MemoryStore} = require("./memoryStore");
const {FirestoreStore} = require("./firestoreStore");

let store = null;

function getStore() {
	if (store) return store;

	const db = getDb();
	store = db ? new FirestoreStore(db) : new MemoryStore();
	return store;
}

/** Tests use this to start from a clean slate. */
function resetStoreForTests(replacement) {
	store = replacement || new MemoryStore();
	return store;
}

module.exports = {getStore, resetStoreForTests, config};
