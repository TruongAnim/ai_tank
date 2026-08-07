<script setup>
import {ref, computed, onMounted, watch} from "vue";
import {RouterLink, useRouter} from "vue-router";
import {currentUser, authReady} from "../firebase";
import {api} from "../api";

const router = useRouter();

const bots = ref([]);
const error = ref("");
const busy = ref(false);
const sort = ref("recent");

const myPick = ref("");
const theirPick = ref("");

const myBots = computed(() =>
	currentUser.value ? bots.value.filter((b) => b.ownerUid === currentUser.value.uid) : []);

const sorted = computed(() => {
	const rows = bots.value.slice();
	if (sort.value === "wins") {
		rows.sort((a, b) => b.wins - a.wins || b.matches - a.matches);
	} else if (sort.value === "played") {
		rows.sort((a, b) => b.matches - a.matches);
	} else if (sort.value === "rate") {
		rows.sort((a, b) => winRate(b) - winRate(a) || b.matches - a.matches);
	}
	return rows;
});

// A bot with one lucky win is not ahead of one with sixty out of a hundred.
function winRate(bot) {
	if (!bot.matches) return -1;
	return bot.wins / bot.matches;
}

function rateText(bot) {
	if (!bot.matches) return "—";
	return Math.round(winRate(bot) * 100) + "%";
}

async function refresh() {
	try {
		bots.value = (await api.listBots()).bots;
	} catch (err) {
		error.value = err.message;
	}
}

/** Pre-fill the challenge form with this opponent and scroll up to it. */
function challengeThis(bot) {
	theirPick.value = bot.id;
	if (!myPick.value && myBots.value.length) myPick.value = myBots.value[0].id;
	window.scrollTo({top: 0, behavior: "smooth"});
}

async function challenge() {
	error.value = "";
	busy.value = true;
	try {
		const data = await api.challenge(myPick.value, theirPick.value);
		router.push("/watch/" + data.match.id);
	} catch (err) {
		error.value = err.message;
	} finally {
		busy.value = false;
	}
}

onMounted(refresh);
watch(authReady, refresh);
</script>

<template>
	<h1>Bots</h1>
	<p class="sub">Every bot in the arena. {{ bots.length }} in total.</p>

	<div v-if="error" class="error" style="margin-bottom:14px">{{ error }}</div>

	<div class="card" v-if="currentUser && myBots.length" style="margin-bottom:22px">
		<label>Challenge</label>
		<div class="grid" style="grid-template-columns: 1fr auto 1fr auto; align-items:center">
			<select v-model="myPick">
				<option value="">your bot…</option>
				<option v-for="b in myBots" :key="b.id" :value="b.id">{{ b.name }}</option>
			</select>
			<span class="muted">vs</span>
			<select v-model="theirPick">
				<option value="">any bot…</option>
				<option v-for="b in bots" :key="b.id" :value="b.id" :disabled="b.id === myPick">
					{{ b.name }} ({{ b.ownerName }})
				</option>
			</select>
			<button :disabled="busy || !myPick || !theirPick" @click="challenge">Fight</button>
		</div>
	</div>

	<div class="card" v-else-if="currentUser" style="margin-bottom:22px">
		<span class="muted">You have no bots yet. </span>
		<RouterLink :to="'/u/' + currentUser.uid">Upload one on your profile.</RouterLink>
	</div>

	<div class="row" style="margin-bottom:10px; justify-content:flex-end">
		<label style="margin:0">Sort by</label>
		<select v-model="sort" style="width:auto">
			<option value="recent">Newest</option>
			<option value="wins">Most wins</option>
			<option value="rate">Win rate</option>
			<option value="played">Most played</option>
		</select>
	</div>

	<div class="card" v-if="sorted.length">
		<table>
			<thead>
				<tr>
					<th>Bot</th>
					<th>Owner</th>
					<th>Language</th>
					<th>Record</th>
					<th>Win rate</th>
					<th></th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="b in sorted" :key="b.id">
					<td>{{ b.name }}</td>
					<td><RouterLink :to="'/u/' + b.ownerUid">{{ b.ownerName }}</RouterLink></td>
					<td class="muted">{{ b.language === "py" ? "Python" : "Javascript" }}</td>
					<td class="muted">{{ b.wins }}W {{ b.losses }}L {{ b.draws }}D</td>
					<td :class="{muted: !b.matches}">{{ rateText(b) }}</td>
					<td style="text-align:right">
						<button v-if="myBots.length && b.id !== myPick" class="ghost"
							@click="challengeThis(b)">Challenge</button>
					</td>
				</tr>
			</tbody>
		</table>
	</div>

	<div v-else class="empty">No bots yet.</div>
</template>
