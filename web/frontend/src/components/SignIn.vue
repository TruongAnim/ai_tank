<script setup>
import {ref} from "vue";
import {signInWithGoogle, signInAsDeveloper, describeAuthError} from "../firebase";
import {track, trackError} from "../analytics";

const props = defineProps({
	// "dev" when the backend has no Firebase project, so no real sign-in works.
	authMode: {type: String, default: "firebase"}
});

const error = ref("");
const busy = ref(false);

async function google() {
	error.value = "";
	busy.value = true;
	try {
		await signInWithGoogle();
		track("login", {method: "google"});
	} catch (err) {
		error.value = describeAuthError(err);
		// Closing the popup is a decision, not a failure, and describeAuthError
		// returns "" for it. Reporting those would drown the real ones - a
		// misconfigured domain, a blocked popup.
		if (error.value) trackError("sign_in", err);
	} finally {
		busy.value = false;
	}
}
</script>

<template>
	<!-- Nothing real can work without a Firebase project, so offer the same
	     shortcut the backend already takes. -->
	<button v-if="authMode === 'dev'" @click="signInAsDeveloper">
		Continue as Local Developer
	</button>

	<div v-else class="signin">
		<button :disabled="busy" @click="google">Sign in with Google</button>
		<p v-if="error" class="signin-error">{{ error }}</p>
	</div>
</template>

<style scoped>
.signin { position: relative; }
.signin-error {
	position: absolute; top: 40px; right: 0; width: 260px; margin: 0;
	background: var(--panel); border: 1px solid var(--danger);
	color: var(--danger); border-radius: 8px; padding: 9px 11px;
	font-size: 13px; z-index: 20;
	box-shadow: 0 12px 34px rgba(0, 0, 0, .45);
}
</style>
