<script setup>
import {ref} from "vue";
import {
	signInWithGoogle, signInWithEmail, signUpWithEmail, signInAsDeveloper,
	describeAuthError
} from "../firebase";

const props = defineProps({
	// "dev" when the backend has no Firebase project, so no real sign-in works.
	authMode: {type: String, default: "firebase"}
});

const open = ref(false);
const mode = ref("in");          // "in" or "up"
const email = ref("");
const password = ref("");
const name = ref("");
const error = ref("");
const busy = ref(false);

async function attempt(action) {
	error.value = "";
	busy.value = true;
	try {
		await action();
		open.value = false;
		email.value = "";
		password.value = "";
		name.value = "";
	} catch (err) {
		error.value = describeAuthError(err);
	} finally {
		busy.value = false;
	}
}

const google = () => attempt(signInWithGoogle);
const submit = () => attempt(() => mode.value === "in"
	? signInWithEmail(email.value, password.value)
	: signUpWithEmail(email.value, password.value, name.value));
</script>

<template>
	<!-- Nothing here can work without a Firebase project, so offer the same
	     shortcut the backend already takes. -->
	<button v-if="authMode === 'dev'" @click="signInAsDeveloper">
		Continue as Local Developer
	</button>

	<template v-else>
		<button @click="open = !open">{{ open ? "Close" : "Sign in" }}</button>

		<div v-if="open" class="signin-panel">
			<button style="width:100%" @click="google">Continue with Google</button>

			<div class="or"><span>or</span></div>

			<div class="row" style="gap:6px; margin-bottom:10px">
				<button class="ghost" :class="{on: mode === 'in'}" style="flex:1"
					@click="mode = 'in'; error = ''">Sign in</button>
				<button class="ghost" :class="{on: mode === 'up'}" style="flex:1"
					@click="mode = 'up'; error = ''">Create account</button>
			</div>

			<form @submit.prevent="submit">
				<div v-if="mode === 'up'" style="margin-bottom:8px">
					<label>Display name</label>
					<input v-model="name" placeholder="optional" autocomplete="nickname" />
				</div>
				<div style="margin-bottom:8px">
					<label>Email</label>
					<input v-model="email" type="email" autocomplete="email" placeholder="you@example.com" />
				</div>
				<div style="margin-bottom:12px">
					<label>Password</label>
					<input v-model="password" type="password" placeholder="at least 6 characters"
						:autocomplete="mode === 'up' ? 'new-password' : 'current-password'" />
				</div>
				<button type="submit" style="width:100%" :disabled="busy || !email || !password">
					{{ mode === "in" ? "Sign in" : "Create account" }}
				</button>
			</form>

			<p v-if="error" class="error" style="margin:10px 0 0">{{ error }}</p>
			<p class="muted" style="margin:10px 0 0; font-size:12px">
				No email verification. Any address works, including a throwaway one.
			</p>
		</div>
	</template>
</template>

<style scoped>
.signin-panel {
	position: absolute; top: 56px; right: 20px; width: 290px;
	background: var(--panel); border: 1px solid var(--line);
	border-radius: 10px; padding: 16px; z-index: 20;
	box-shadow: 0 12px 34px rgba(0, 0, 0, .45);
}
.or {
	display: flex; align-items: center; gap: 10px;
	color: var(--muted); font-size: 12px; margin: 14px 0;
}
.or::before, .or::after {
	content: ""; flex: 1; height: 1px; background: var(--line);
}
button.ghost.on { border-color: var(--accent); color: var(--accent); }
</style>
