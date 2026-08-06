<script setup>
import {ref, computed, onMounted, watch} from "vue";
import {useRouter} from "vue-router";
import {currentUser, authReady} from "../firebase";
import {api} from "../api";

const router = useRouter();

const bots = ref([]);
const error = ref("");
const notice = ref("");
const busy = ref(false);

const name = ref("");
const language = ref("py");
const source = ref("");
const filename = ref("");

const myBots = computed(() =>
	currentUser.value ? bots.value.filter((b) => b.ownerUid === currentUser.value.uid) : []);
const otherBots = computed(() =>
	currentUser.value ? bots.value.filter((b) => b.ownerUid !== currentUser.value.uid) : bots.value);

const myPick = ref("");
const theirPick = ref("");

async function refresh() {
	try {
		bots.value = (await api.listBots()).bots;
	} catch (err) {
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
		name.value = "";
		source.value = "";
		filename.value = "";
		await refresh();
	} catch (err) {
		error.value = err.message;
	} finally {
		busy.value = false;
	}
}

async function remove(bot) {
	if (!confirm("Delete " + bot.name + "? Past matches keep working.")) return;
	try {
		await api.deleteBot(bot.id);
		await refresh();
	} catch (err) {
		error.value = err.message;
	}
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
	<p class="sub">One file per bot, Python or Javascript. Start from a template in <span class="mono">Bots/</span>.</p>

	<div v-if="error" class="error" style="margin-bottom:14px">{{ error }}</div>

	<div v-if="authReady && !currentUser" class="empty">
		Sign in to upload a bot. You can still browse and watch without an account.
	</div>

	<template v-else-if="currentUser">
		<!-- ------------------------------------------------------- upload -->
		<div class="card" style="margin-bottom:22px">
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
				<button :disabled="busy || !name || !source.trim()" @click="upload">Upload</button>
				<span v-if="notice" class="muted">{{ notice }}</span>
			</div>
		</div>

		<!-- ---------------------------------------------------- challenge -->
		<div class="card" style="margin-bottom:22px">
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
	</template>

	<!-- ------------------------------------------------------------ lists -->
	<h1 v-if="myBots.length">Your bots</h1>
	<div class="card" v-if="myBots.length" style="margin-bottom:22px">
		<table>
			<thead><tr><th>Name</th><th>Language</th><th>Record</th><th></th></tr></thead>
			<tbody>
				<tr v-for="b in myBots" :key="b.id">
					<td>{{ b.name }}</td>
					<td class="muted">{{ b.language === "py" ? "Python" : "Javascript" }}</td>
					<td class="muted">{{ b.wins }}W {{ b.losses }}L {{ b.draws }}D</td>
					<td style="text-align:right">
						<button class="danger" @click="remove(b)">Delete</button>
					</td>
				</tr>
			</tbody>
		</table>
	</div>

	<h1>Everyone else</h1>
	<div class="card" v-if="otherBots.length">
		<table>
			<thead><tr><th>Name</th><th>Owner</th><th>Language</th><th>Record</th></tr></thead>
			<tbody>
				<tr v-for="b in otherBots" :key="b.id">
					<td>{{ b.name }}</td>
					<td class="muted">{{ b.ownerName }}</td>
					<td class="muted">{{ b.language === "py" ? "Python" : "Javascript" }}</td>
					<td class="muted">{{ b.wins }}W {{ b.losses }}L {{ b.draws }}D</td>
				</tr>
			</tbody>
		</table>
	</div>
	<div v-else class="empty">No other bots yet.</div>
</template>
