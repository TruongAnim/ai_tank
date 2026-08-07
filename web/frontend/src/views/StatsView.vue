<script setup>
import {ref, onMounted} from "vue";
import {RouterLink} from "vue-router";
import {currentUser} from "../firebase";
import {api} from "../api";

// Arena-wide only. Anything about one player lives on their profile.
const site = ref(null);
const error = ref("");

async function refresh() {
	try {
		site.value = (await api.stats()).stats;
	} catch (err) {
		error.value = err.message;
	}
}

onMounted(refresh);
</script>

<template>
	<h1>Stats</h1>
	<p class="sub">
		Everything that has happened in this arena.
		<template v-if="currentUser">
			Your own numbers are on
			<RouterLink :to="'/u/' + currentUser.uid">your profile</RouterLink>.
		</template>
	</p>

	<div v-if="error" class="error">{{ error }}</div>

	<template v-if="site">
		<div class="grid" style="grid-template-columns: repeat(4, 1fr); margin-bottom:26px">
			<div class="stat"><div class="n">{{ site.users }}</div><div class="k">players</div></div>
			<div class="stat"><div class="n">{{ site.bots }}</div><div class="k">bots</div></div>
			<div class="stat"><div class="n">{{ site.matches }}</div><div class="k">matches</div></div>
			<div class="stat"><div class="n">{{ site.averageSeconds }}s</div><div class="k">average length</div></div>
		</div>

		<div class="grid" style="grid-template-columns: 1fr 1fr; margin-bottom:26px">
			<div class="card">
				<label>Matches by status</label>
				<table>
					<tbody>
						<tr><td>Finished</td><td style="text-align:right">{{ site.finished }}</td></tr>
						<tr><td>Running</td><td style="text-align:right">{{ site.running }}</td></tr>
						<tr><td>Queued</td><td style="text-align:right">{{ site.queued }}</td></tr>
						<tr><td class="muted">Failed</td><td style="text-align:right" class="muted">{{ site.failed }}</td></tr>
					</tbody>
				</table>
			</div>
			<div class="card">
				<label>Results</label>
				<table>
					<tbody>
						<tr><td class="t1">Team 1 won</td><td style="text-align:right">{{ site.byResult.TEAM_1_WIN }}</td></tr>
						<tr><td class="t2">Team 2 won</td><td style="text-align:right">{{ site.byResult.TEAM_2_WIN }}</td></tr>
						<tr><td>Draw</td><td style="text-align:right">{{ site.byResult.DRAW }}</td></tr>
						<tr><td class="muted">Draw, nothing destroyed</td><td style="text-align:right" class="muted">{{ site.byResult.BAD_DRAW }}</td></tr>
					</tbody>
				</table>
			</div>
		</div>

		<div class="card">
			<label>Bots by language</label>
			<table>
				<tbody>
					<tr><td>Python</td><td style="text-align:right">{{ site.botsByLanguage.py || 0 }}</td></tr>
					<tr><td>Javascript</td><td style="text-align:right">{{ site.botsByLanguage.js || 0 }}</td></tr>
				</tbody>
			</table>
		</div>

		<p class="muted" style="margin-top:20px; font-size:13px">
			Team 1 plays the left side and Team 2 the right. A lopsided split
			between them means the map or the starting positions favour one side,
			not that one language is better.
		</p>
	</template>
</template>
