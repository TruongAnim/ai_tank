<script setup>
import {computed} from "vue";
import {RouterLink} from "vue-router";

const props = defineProps({match: {type: Object, required: true}});

const resultText = computed(() => {
	switch (props.match.result) {
		case "TEAM_1_WIN": return props.match.p1.botName + " won";
		case "TEAM_2_WIN": return props.match.p2.botName + " won";
		case "DRAW": return "Draw";
		case "BAD_DRAW": return "Draw, nothing destroyed";
		default: return "";
	}
});

// A running match can be watched live; a finished one still has its replay.
const watchable = computed(() =>
	props.match.status === "running" || props.match.status === "finished");
</script>

<template>
	<tr>
		<td>
			<span class="t1">{{ match.p1.botName }}</span>
			<span class="muted"> (<RouterLink :to="'/u/' + match.p1.ownerUid">{{ match.p1.displayName }}</RouterLink>)</span>
			<span class="muted"> vs </span>
			<span class="t2">{{ match.p2.botName }}</span>
			<span class="muted"> (<RouterLink :to="'/u/' + match.p2.ownerUid">{{ match.p2.displayName }}</RouterLink>)</span>
		</td>
		<td>
			<span class="pill" :class="match.status">{{ match.status }}</span>
		</td>
		<td>
			<span v-if="match.status === 'finished'">
				{{ resultText }}
				<span class="muted" v-if="match.durationSeconds"> &middot; {{ match.durationSeconds }}s</span>
			</span>
			<span v-else-if="match.status === 'failed'" class="muted">{{ match.errorMessage }}</span>
			<span v-else class="muted">&mdash;</span>
		</td>
		<td style="text-align:right">
			<RouterLink v-if="watchable" :to="'/watch/' + match.id" class="btn">
				{{ match.status === "running" ? "Watch live" : "Replay" }}
			</RouterLink>
		</td>
	</tr>
</template>
