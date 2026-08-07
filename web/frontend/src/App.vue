<script setup>
import {ref, onMounted, watch} from "vue";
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

// Firebase knows who signed in; the backend does not until someone tells it.
// Without this the first thing a new player sees on their own profile is
// "No such player", because no user record exists until they upload a bot.
watch(currentUser, async (user) => {
	if (!user) return;
	try {
		await api.me();
	} catch (err) {
		// A rejected token means the backend cannot verify this session. The
		// next action will surface it with a message that fits the action.
	}
}, {immediate: true});
</script>

<template>
	<nav class="nav">
		<RouterLink to="/" class="brand">AI <span>TANK</span></RouterLink>
		<RouterLink to="/" class="tab">Matches</RouterLink>
		<RouterLink to="/bots" class="tab">Bots</RouterLink>
		<RouterLink to="/stats" class="tab">Stats</RouterLink>
		<RouterLink to="/guide" class="tab">Guide</RouterLink>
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

	<!--
		Say why the usual sign-in is missing. In local mode the backend ignores
		tokens and credits everything to one developer, so signing in with
		Google would show your real name in the header while your bots and
		matches belonged to someone else - worse than not offering it.
	-->
	<div v-if="authMode === 'dev'" class="local-banner">
		<strong>Local mode.</strong>
		Data is kept in memory and Google sign-in is off.
		Restart with <span class="mono">scripts/web.sh</span> (no
		<span class="mono">--local</span>) to use your Firebase project.
	</div>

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

.local-banner {
	background: rgba(245, 165, 36, .1);
	border-bottom: 1px solid rgba(245, 165, 36, .3);
	color: var(--muted);
	padding: 9px 20px;
	font-size: 13px;
}
.local-banner strong { color: var(--accent); font-weight: 600; }
</style>
