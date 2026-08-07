<script setup>
import {ref, onMounted, onUnmounted} from "vue";
import {collection, query, orderBy, limit, onSnapshot} from "firebase/firestore";
import {db} from "../firebase";
import {api, backendMode} from "../api";
import MatchRow from "../components/MatchRow.vue";

const matches = ref([]);
const queue = ref(null);
const error = ref("");
const live = ref(false);

let stop = null;
let poll = null;

// The board updates itself: Firestore pushes every change to this listener, so
// a queued match turning into a running one appears without anyone refreshing.
// Falling back to polling keeps the page working if the rules ever change.
function listen() {
	const q = query(collection(db, "matches"), orderBy("createdAt", "desc"), limit(50));
	stop = onSnapshot(q,
		(snapshot) => {
			matches.value = snapshot.docs.map((d) => d.data());
			live.value = true;
			error.value = "";
		},
		(err) => {
			live.value = false;
			error.value = "Live updates are off (" + err.code + "). Falling back to polling.";
			startPolling();
		}
	);
}

async function refresh() {
	try {
		const data = await api.listMatches({limit: 50});
		matches.value = data.matches;
		queue.value = data.queue;
	} catch (err) {
		error.value = err.message;
	}
}

function startPolling() {
	if (poll) return;
	refresh();
	poll = setInterval(refresh, 4000);
}

onMounted(async () => {
	await refresh();    // also fills the queue counters, which are not in Firestore

	// Only let Firestore drive the list when it is actually the source of
	// truth. A dev backend keeps everything in memory, so its Firestore is
	// empty and a listener would report zero matches over the top of the real
	// ones we just fetched.
	try {
		await api.health();
	} catch (err) { /* refresh already reported it */ }

	if (backendMode.value === "dev") {
		startPolling();
	} else {
		listen();
		poll = setInterval(() => api.listMatches({limit: 1})
			.then((d) => (queue.value = d.queue)).catch(() => {}), 5000);
	}
});

onUnmounted(() => {
	if (stop) stop();
	if (poll) clearInterval(poll);
});
</script>

<template>
	<h1>Matches</h1>
	<p class="sub">
		Every match in the arena.
		<span v-if="queue">
			{{ queue.running }} running, {{ queue.queued }} waiting, {{ queue.slots }} slots.
		</span>
		<span v-if="live" class="muted">Updating live.</span>
	</p>

	<div v-if="error" class="error" style="margin-bottom:14px">{{ error }}</div>

	<div class="card" v-if="matches.length">
		<table>
			<thead>
				<tr>
					<th>Match</th>
					<th>Status</th>
					<th>Result</th>
					<th></th>
				</tr>
			</thead>
			<tbody>
				<MatchRow v-for="m in matches" :key="m.id" :match="m" />
			</tbody>
		</table>
	</div>

	<div v-else class="empty">
		No matches yet. Upload a bot and challenge someone.
	</div>
</template>
