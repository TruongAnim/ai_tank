<script setup>
import {ref, computed, onMounted, watch} from "vue";
import {RouterLink, useRouter} from "vue-router";
import {currentUser, authReady} from "../firebase";
import {api} from "../api";
import {track, trackError} from "../analytics";

const router = useRouter();

const bots = ref([]);
const error = ref("");
const busy = ref(false);
const sort = ref("recent");

const myPick = ref("");
const theirPick = ref("");

const myBots = computed(() =>
	currentUser.value ? bots.value.filter((b) => b.ownerUid === currentUser.value.uid) : []);

// A bot cannot fight itself. Both selects grey out whatever the other one
// holds, which stops it happening at all; these watchers are the backstop for
// the cases a disabled option cannot cover - challengeThis() setting a value
// directly, or the lists changing underneath a selection.
watch(myPick, (picked) => {
	if (picked && picked === theirPick.value) theirPick.value = "";
});
watch(theirPick, (picked) => {
	if (picked && picked === myPick.value) myPick.value = "";
});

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
	// The first of MY bots that is not this one. Taking myBots[0] blindly
	// picks the opponent itself when you challenge your own bot, which the
	// watchers then have to undo in front of you.
	if (!myPick.value) {
		const mine = myBots.value.find((b) => b.id !== bot.id);
		if (mine) myPick.value = mine.id;
	}
	window.scrollTo({top: 0, behavior: "smooth"});
}

async function challenge() {
	error.value = "";
	busy.value = true;
	try {
		const data = await api.challenge(myPick.value, theirPick.value);
		track("match_create");
		router.push("/watch/" + data.match.id);
	} catch (err) {
		error.value = err.message;
		// 429 is the arena being full. Worth counting on its own: if people
		// keep hitting it, five slots is not enough.
		if (err.status === 429) track("match_blocked", {reason: "arena_full"});
		else trackError("match_create", err);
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
			<!-- Each side greys out whatever the other holds. A bot cannot
			     fight itself, and finding that out from a red message after
			     pressing Fight is a worse way to learn it. -->
			<select v-model="myPick">
				<option value="">your bot…</option>
				<option v-for="b in myBots" :key="b.id" :value="b.id" :disabled="b.id === theirPick">
					{{ b.name }}
				</option>
			</select>
			<span class="muted">vs</span>
			<select v-model="theirPick">
				<option value="">any bot…</option>
				<option v-for="b in bots" :key="b.id" :value="b.id" :disabled="b.id === myPick">
					{{ b.name }} ({{ b.ownerName }})
				</option>
			</select>
			<button :disabled="busy || !myPick || !theirPick || myPick === theirPick"
				@click="challenge">Fight</button>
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
