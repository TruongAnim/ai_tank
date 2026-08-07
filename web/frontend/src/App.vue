<script setup>
import {ref, onMounted} from "vue";
import {RouterLink, RouterView} from "vue-router";
import {currentUser, authReady, signOut, restoreDeveloperSession} from "./firebase";
import {api} from "./api";
import SignIn from "./components/SignIn.vue";

// "dev" when the backend runs without a Firebase project. Assume the real
// thing until told otherwise, so a slow health check never flashes a
// developer shortcut on a production site.
const authMode = ref("firebase");

onMounted(async () => {
	try {
		const health = await api.health();
		if (health.auth) authMode.value = health.auth;
		if (health.auth === "dev") restoreDeveloperSession();
	} catch (err) {
		// Backend down. The sign-in button will fail with a clearer message.
	}
});
</script>

<template>
	<nav class="nav">
		<RouterLink to="/" class="brand">AI <span>TANK</span></RouterLink>
		<RouterLink to="/" class="tab">Matches</RouterLink>
		<RouterLink to="/bots" class="tab">Bots</RouterLink>
		<RouterLink to="/stats" class="tab">Stats</RouterLink>
		<span class="spacer"></span>

		<template v-if="authReady || authMode === 'dev'">
			<div v-if="currentUser" class="who">
				<RouterLink :to="'/u/' + currentUser.uid" class="me">
					<img v-if="currentUser.photoURL" :src="currentUser.photoURL" alt="" />
					<span>{{ currentUser.displayName }}</span>
				</RouterLink>
				<button class="ghost" @click="signOut">Sign out</button>
			</div>
			<SignIn v-else :auth-mode="authMode" />
		</template>
	</nav>

	<div class="wrap">
		<RouterView />
	</div>
</template>

<style scoped>
.me {
	display: flex; align-items: center; gap: 9px;
	color: var(--text); text-decoration: none;
}
.me:hover { color: var(--accent); text-decoration: none; }
.me img { width: 26px; height: 26px; border-radius: 50%; }
</style>
