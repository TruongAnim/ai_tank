<script setup>
import {RouterLink, RouterView} from "vue-router";
import {currentUser, authReady, signIn, signOut} from "./firebase";
</script>

<template>
	<nav class="nav">
		<RouterLink to="/" class="brand">AI <span>TANK</span></RouterLink>
		<RouterLink to="/" class="tab">Matches</RouterLink>
		<RouterLink to="/bots" class="tab">Bots</RouterLink>
		<RouterLink to="/stats" class="tab">Stats</RouterLink>
		<span class="spacer"></span>

		<template v-if="authReady">
			<div v-if="currentUser" class="who">
				<img v-if="currentUser.photoURL" :src="currentUser.photoURL" alt="" />
				<span>{{ currentUser.displayName }}</span>
				<button class="ghost" @click="signOut">Sign out</button>
			</div>
			<button v-else @click="signIn">Sign in with Google</button>
		</template>
	</nav>

	<div class="wrap">
		<RouterView />
	</div>
</template>
