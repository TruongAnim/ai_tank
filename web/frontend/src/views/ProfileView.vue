<script setup>
import {ref, computed, onMounted, watch} from "vue";
import {RouterLink} from "vue-router";
import {currentUser} from "../firebase";
import {api, limits} from "../api";
import {track, trackError} from "../analytics";
import MatchRow from "../components/MatchRow.vue";

const props = defineProps({uid: {type: String, required: true}});

const profile = ref(null);
const bots = ref([]);
const stats = ref(null);
const matches = ref([]);
const error = ref("");
const notice = ref("");
const busy = ref(false);

// Upload form, only shown on your own profile.
const name = ref("");
const language = ref("py");
const source = ref("");
const filename = ref("");

const isMe = computed(() => currentUser.value && currentUser.value.uid === props.uid);

// The backend enforces this; showing it here is so nobody writes a bot, opens
// the page and only then finds out they have to delete one first.
const botLimit = computed(() => limits.value.maxBotsPerUser);
const atBotLimit = computed(() => isMe.value && bots.value.length >= botLimit.value);

const initials = computed(() => {
	const n = (profile.value && profile.value.displayName) || "?";
	return n.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
});

async function load() {
	const data = await api.profile(props.uid);
	profile.value = data.user;
	bots.value = data.bots;
	stats.value = data.stats;
	matches.value = (await api.listMatches({uid: props.uid, limit: 50})).matches;
}

async function refresh() {
	error.value = "";
	try {
		await load();
	} catch (err) {
		// Your own profile can 404 in the moment between signing in and the
		// backend hearing about it. Register, then try once more.
		if (isMe.value) {
			try {
				await api.me();
				await load();
				return;
			} catch (retryError) {
				error.value = retryError.message;
				return;
			}
		}
		error.value = err.message;
	}
}

function onFile(event) {
	const file = event.target.files[0];
	if (!file) return;

	filename.value = file.name;
	if (file.name.endsWith(".py")) language.value = "py";
	else if (file.name.endsWith(".js")) language.value = "js";
	if (!name.value) name.value = file.name.replace(/\.(py|js)$/, "");

	const reader = new FileReader();
	reader.onload = () => (source.value = String(reader.result));
	reader.readAsText(file);
}

async function upload() {
	error.value = "";
	notice.value = "";
	busy.value = true;
	try {
		const data = await api.uploadBot(name.value, language.value, source.value);
		notice.value = "Uploaded " + data.bot.name + ".";
		track("bot_upload", {language: language.value});
		name.value = "";
		source.value = "";
		filename.value = "";
		await refresh();
	} catch (err) {
		error.value = err.message;
		// 409 is the bot limit, and it is the one refusal worth counting
		// separately: if it happens often, the limit is too low.
		if (err.status === 409) track("bot_upload_blocked", {reason: "limit"});
		else trackError("bot_upload", err);
	} finally {
		busy.value = false;
	}
}

async function remove(bot) {
	if (!confirm("Delete " + bot.name + "? Finished matches keep working.")) return;
	try {
		await api.deleteBot(bot.id);
		track("bot_delete", {language: bot.language});
		await refresh();
	} catch (err) {
		error.value = err.message;
		trackError("bot_delete", err);
	}
}

onMounted(refresh);
watch(() => props.uid, refresh);
watch(currentUser, refresh);
</script>

<template>
	<div v-if="error" class="error" style="margin-top:26px">{{ error }}</div>

	<template v-if="profile">
		<!-- ------------------------------------------------------- identity -->
		<div class="row" style="gap:16px; margin:26px 0 20px">
			<img v-if="profile.photoURL" :src="profile.photoURL" alt="" class="avatar" />
			<div v-else class="avatar avatar-fallback">{{ initials }}</div>
			<div>
				<h1 style="margin:0">{{ profile.displayName }}</h1>
				<p class="sub" style="margin:2px 0 0">
					<span v-if="isMe">This is you. </span>
					<span v-if="profile.createdAt">Joined {{ profile.createdAt.slice(0, 10) }}</span>
				</p>
			</div>
		</div>

		<!-- ---------------------------------------------------------- stats -->
		<div class="grid" v-if="stats" style="grid-template-columns: repeat(4, 1fr); margin-bottom:26px">
			<div class="stat"><div class="n">{{ stats.bots }}</div><div class="k">bots</div></div>
			<div class="stat"><div class="n">{{ stats.matches }}</div><div class="k">matches</div></div>
			<div class="stat"><div class="n">{{ stats.finished }}</div><div class="k">finished</div></div>
			<div class="stat"><div class="n">{{ stats.averageSeconds }}s</div><div class="k">average length</div></div>
		</div>

		<!-- --------------------------------------------------------- upload -->
		<template v-if="isMe">
			<h1>Upload a bot</h1>
			<p class="sub">
				One file, Python or Javascript. Start from a template in <span class="mono">Bots/</span>.
				You are using {{ bots.length }} of your {{ botLimit }} bot slots.
			</p>

			<!-- Said before the Upload button is pressed, not after. Writing a
			     bot and only then being told to go delete one is a bad way to
			     find out about a limit. -->
			<div v-if="atBotLimit" class="error" style="margin-bottom:14px">
				You have all {{ botLimit }} of your bots. Delete one below before uploading another.
			</div>

			<div class="card" style="margin-bottom:26px">
				<div class="grid" style="grid-template-columns: 1fr 140px 160px; align-items:end">
					<div>
						<label>Name</label>
						<input v-model="name" placeholder="Sniper" maxlength="60" />
					</div>
					<div>
						<label>Language</label>
						<select v-model="language">
							<option value="py">Python</option>
							<option value="js">Javascript</option>
						</select>
					</div>
					<div>
						<label>File</label>
						<input type="file" accept=".py,.js" @change="onFile" />
					</div>
				</div>
				<p class="muted" style="margin:12px 0 0; font-size:13px">
					<span v-if="filename">{{ filename }} &middot; {{ source.length }} characters</span>
					<span v-else>Pick a .py or .js file, or paste the source below.</span>
				</p>
				<textarea v-model="source" rows="6" style="margin-top:10px"
					placeholder="# or paste your bot here"></textarea>
				<div class="row" style="margin-top:12px">
					<button :disabled="busy || atBotLimit || !name || !source.trim()"
						@click="upload">Upload</button>
					<span v-if="notice" class="muted">{{ notice }}</span>
				</div>
			</div>
		</template>

		<!-- ----------------------------------------------------------- bots -->
		<h1>{{ isMe ? "Your bots" : "Bots" }}</h1>
		<div class="card" v-if="bots.length" style="margin-bottom:26px">
			<table>
				<thead>
					<tr><th>Name</th><th>Language</th><th>Record</th><th></th></tr>
				</thead>
				<tbody>
					<tr v-for="b in bots" :key="b.id">
						<td>{{ b.name }}</td>
						<td class="muted">{{ b.language === "py" ? "Python" : "Javascript" }}</td>
						<td class="muted">{{ b.wins }}W {{ b.losses }}L {{ b.draws }}D</td>
						<td style="text-align:right">
							<button v-if="isMe" class="danger" @click="remove(b)">Delete</button>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<div v-else class="empty" style="margin-bottom:26px">
			<span v-if="isMe">No bots yet. Upload one above.</span>
			<span v-else>No bots yet.</span>
		</div>

		<!-- -------------------------------------------------------- matches -->
		<h1>Matches</h1>
		<div class="card" v-if="matches.length">
			<table>
				<thead>
					<tr><th>Match</th><th>Status</th><th>Result</th><th></th></tr>
				</thead>
				<tbody>
					<MatchRow v-for="m in matches" :key="m.id" :match="m" />
				</tbody>
			</table>
		</div>
		<div v-else class="empty">
			No matches yet.
			<RouterLink v-if="isMe" to="/bots">Challenge someone.</RouterLink>
		</div>
	</template>
</template>

<style scoped>
.avatar {
	width: 64px; height: 64px; border-radius: 50%;
	border: 1px solid var(--line); object-fit: cover;
}
.avatar-fallback {
	display: flex; align-items: center; justify-content: center;
	background: var(--panel-2); color: var(--muted);
	font-weight: 700; font-size: 22px; letter-spacing: 1px;
}
</style>
