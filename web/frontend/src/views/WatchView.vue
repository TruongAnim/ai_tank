<script setup>
import {ref, computed, onMounted, onUnmounted} from "vue";
import {doc, onSnapshot} from "firebase/firestore";
import {db} from "../firebase";
import {api, backendMode, relayPort} from "../api";
import {track, trackError} from "../analytics";

const props = defineProps({id: {type: String, required: true}});

const match = ref(null);
const error = ref("");

let stop = null;
let poll = null;

// A bot that never connects forfeits, and the server reports that as a normal
// win after a fraction of a second. The replay of such a match holds a single
// frame and not even the map, so rendering it shows an empty board that looks
// like a broken page. Say what happened instead.
const forfeit = computed(() =>
	match.value &&
	match.value.status === "finished" &&
	match.value.durationSeconds !== null &&
	match.value.durationSeconds < 2);

const forfeitText = computed(() => {
	if (!forfeit.value) return "";
	const m = match.value;
	const loser = m.result === "TEAM_1_WIN" ? m.p2 : (m.result === "TEAM_2_WIN" ? m.p1 : null);
	if (!loser) return "Neither bot managed to start, so there was nothing to play.";
	return loser.botName + " never joined the match, so it forfeited. " +
		"The usual cause is a crash on startup - run it locally first.";
});

// The Observer is a canvas app built on global variables, so it lives in an
// iframe rather than being folded into Vue. It also means a re-render of this
// page cannot interrupt a match someone is watching.
const observerUrl = computed(() => {
	if (!match.value || forfeit.value) return "";

	if (match.value.status === "running") {
		// No port means the relay shares this origin, which is what nginx
		// arranges in production so it is covered by the same certificate.
		const relay = relayPort.value === null ? "" : "&relay=" + relayPort.value;
		return "/Observer/watch.html?match=" + props.id + relay;
	}
	if (match.value.status === "finished" && match.value.replayPath) {
		return "/Observer/watch.html?replay=" +
			encodeURIComponent("/replays/" + match.value.replayPath);
	}
	return "";
});

const heading = computed(() => {
	if (!match.value) return "Loading…";
	const m = match.value;
	if (m.status === "queued") return "Waiting for a free slot…";
	if (m.status === "running") return "Live";
	if (m.status === "failed") return "This match failed";
	if (forfeit.value) return "Won by forfeit";
	return "Replay";
});

onMounted(async () => {
	try {
		const data = await api.getMatch(props.id);
		match.value = data.match;
		// Watching live and watching a replay are the same page and the same
		// code path, so the split is only visible if it is recorded here.
		track("watch_match", {mode: data.live ? "live" : "replay", status: data.match.status});
	} catch (err) {
		error.value = err.message;
		trackError("watch_match", err);
		return;
	}

	// Follow the match so a queued one starts playing by itself once a slot
	// frees up, and a live one switches to its replay when it ends.
	// Same reasoning as the match board: on a dev backend Firestore holds
	// nothing, so only listen when it is the real source of truth.
	if (backendMode.value !== "dev") {
		stop = onSnapshot(doc(db, "matches", props.id),
			(snapshot) => {
				if (snapshot.exists()) match.value = snapshot.data();
			},
			() => { /* rules or network: the poll below keeps the page working */ }
		);
	}

	// The listener is the fast path, not the only one. It reports nothing when
	// the backend runs on the in-memory store, and nothing if the Firestore
	// rules are ever tightened - the page still has to notice a match ending.
	poll = setInterval(async () => {
		if (match.value && (match.value.status === "finished" || match.value.status === "failed")) {
			clearInterval(poll);
			poll = null;
			return;
		}
		try {
			match.value = (await api.getMatch(props.id)).match;
		} catch (err) {
			// Transient. The next tick tries again.
		}
	}, 3000);
});

onUnmounted(() => {
	if (stop) stop();
	if (poll) clearInterval(poll);
});
</script>

<template>
	<h1>{{ heading }}</h1>

	<p class="sub" v-if="match">
		<span class="t1">{{ match.p1.botName }}</span>
		<span class="muted"> ({{ match.p1.displayName }})</span>
		<span class="muted"> vs </span>
		<span class="t2">{{ match.p2.botName }}</span>
		<span class="muted"> ({{ match.p2.displayName }})</span>
	</p>

	<div v-if="error" class="error">{{ error }}</div>

	<div v-if="match && match.status === 'failed'" class="error">
		{{ match.errorMessage }}
	</div>

	<div v-if="forfeit" class="error">
		{{ forfeitText }}
	</div>

	<div v-if="observerUrl" class="card" style="padding:0; overflow:hidden">
		<iframe :src="observerUrl" style="width:100%; height:800px; border:0; display:block"
			title="Match"></iframe>
	</div>

	<div v-else-if="match && match.status === 'queued'" class="empty">
		Queued. This page starts playing by itself the moment the match begins.
	</div>

	<p class="muted" style="margin-top:14px; font-size:13px"
		v-if="match && match.status === 'running'">
		Joining late is fine: the match is replayed from its first frame and then
		catches up to live. The arrows in the panel scrub back and forth.
	</p>
</template>
