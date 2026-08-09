<script setup>
// ====================================================================================
// The front door.
//
// Everything on this page is real. The numbers come from /api/stats and the
// replay in the hero is a match that actually happened - a landing page for a
// friends' arena is the wrong place to invent a leaderboard, and the whole
// point of the panel is that you are watching two of these bots fight.
// ====================================================================================

import {ref, computed, onMounted} from "vue";
import {RouterLink} from "vue-router";
import {currentUser} from "../firebase";
import {api} from "../api";
import {track} from "../analytics";

const stats = ref(null);
const queue = ref({running: 0, queued: 0, slots: 5});
const replayable = ref([]);
const shown = ref(null);

// A forfeited match writes a replay with a single frame and not even the map,
// so it renders as an empty board. Two seconds is the giveaway; five is a
// comfortable margin for a match that really was played.
const MIN_WATCHABLE_SECONDS = 5;

const observerUrl = computed(() => {
	if (!shown.value) return "";
	return "/Observer/watch.html?mute=1&replay=" +
		encodeURIComponent("/replays/" + shown.value.replayPath);
});

const liveNow = computed(() => queue.value.running > 0);

const numbers = computed(() => {
	const s = stats.value;
	return [
		{n: s ? s.finished : "—", k: "matches played"},
		{n: s ? s.bots : "—", k: "bots in the arena"},
		{n: s ? s.users : "—", k: "players"},
		{n: s && s.averageSeconds ? Math.round(s.averageSeconds) + "s" : "—", k: "average match"}
	];
});

function pickRandom() {
	const pool = replayable.value;
	if (!pool.length) return;
	if (pool.length === 1) {
		shown.value = pool[0];
		return;
	}
	// Never the same one twice in a row - a shuffle button that sometimes does
	// nothing looks broken.
	let next = shown.value;
	while (next === shown.value) {
		next = pool[Math.floor(Math.random() * pool.length)];
	}
	shown.value = next;
}

function shuffle() {
	pickRandom();
	track("home_replay_shuffle");
}

onMounted(async () => {
	try {
		const data = await api.stats();
		stats.value = data.stats;
		queue.value = data.queue;
	} catch (err) {
		// The page is still worth showing without the counters.
	}

	try {
		const {matches} = await api.listMatches({status: "finished", limit: 60});
		replayable.value = matches.filter((m) =>
			m.replayPath && (m.durationSeconds || 0) >= MIN_WATCHABLE_SECONDS);
		pickRandom();
	} catch (err) {
		// No replay panel, and the hero copy carries the page on its own.
	}
});
</script>

<template>
	<div class="home">
		<!-- ------------------------------------------------------------ hero -->
		<section class="hero">
			<div class="pitch">
				<span v-if="liveNow" class="badge live">
					<i></i>{{ queue.running }} match{{ queue.running === 1 ? "" : "es" }} live right now
				</span>
				<span v-else class="badge">A friends-only tank arena</span>

				<h1 class="big">Write a bot.<br />Watch it fight.</h1>

				<p class="lede">
					Two programs meet on a 20&times;20 map with four tanks each. Nobody touches a
					keyboard once it starts &mdash; your code decides everything, ten times a
					second, for up to two and a half minutes.
				</p>

				<div class="cta">
					<RouterLink to="/guide" class="btn">Read the guide</RouterLink>
					<RouterLink to="/matches" class="btn ghost-btn">Watch the matches</RouterLink>
				</div>

				<p class="langs">
					<span class="mono">Python</span>
					<span class="mono">JavaScript</span>
					<span class="mono">C++</span>
					<span class="muted">&mdash; one file, no dependencies</span>
				</p>
			</div>

			<!-- The replay is the argument. Nothing describes this as well as
			     watching two bots actually go at it. -->
			<div class="screen">
				<div class="screen-bar">
					<template v-if="shown">
						<span class="dot"></span>
						<span class="who">
							<span class="t1">{{ shown.p1.botName }}</span>
							<span class="muted"> vs </span>
							<span class="t2">{{ shown.p2.botName }}</span>
						</span>
						<span class="spacer"></span>
						<button class="tiny" @click="shuffle" title="Show a different match">
							Shuffle
						</button>
					</template>
					<span v-else class="muted">No matches yet</span>
				</div>

				<iframe v-if="observerUrl" :key="shown.id" :src="observerUrl"
					class="observer" title="A recent match" scrolling="no"></iframe>

				<div v-else class="screen-empty">
					<p>Nothing has been played here yet.</p>
					<RouterLink to="/guide">Be the first &rarr;</RouterLink>
				</div>

				<div v-if="shown" class="screen-foot">
					<span class="muted">{{ shown.durationSeconds }}s &middot; replay</span>
					<RouterLink :to="'/watch/' + shown.id">Open full size &rarr;</RouterLink>
				</div>
			</div>
		</section>

		<!-- ----------------------------------------------------------- stats -->
		<section class="numbers">
			<div v-for="item in numbers" :key="item.k" class="stat">
				<div class="n">{{ item.n }}</div>
				<div class="k">{{ item.k }}</div>
			</div>
		</section>

		<!-- ------------------------------------------------------------ how -->
		<section>
			<h2 class="section-title">How it works</h2>
			<div class="steps">
				<article class="card step">
					<span class="num">1</span>
					<h3>Write two functions</h3>
					<p>
						Download a template. Almost all of it is protocol plumbing you can
						ignore &mdash; you fill in where your tanks start, and what they do
						on each tick.
					</p>
				</article>
				<article class="card step">
					<span class="num">2</span>
					<h3>Upload the file</h3>
					<p>
						One file, nothing to install, nothing to configure. It sits on your
						profile until you challenge somebody with it.
					</p>
				</article>
				<article class="card step">
					<span class="num">3</span>
					<h3>Watch it fight</h3>
					<p>
						Pick an opponent and press Fight. The match plays live in the browser,
						and the replay is kept so you can watch it again.
					</p>
				</article>
			</div>
		</section>

		<!-- ----------------------------------------------------------- rules -->
		<section>
			<h2 class="section-title">The short version of the rules</h2>
			<div class="facts">
				<div class="fact"><b>4 tanks</b><span>light, medium or heavy &mdash; you choose</span></div>
				<div class="fact"><b>3 bases</b><span>lose the main one and you lose</span></div>
				<div class="fact"><b>10 ticks/s</b><span>100ms to decide, or your tanks idle</span></div>
				<div class="fact"><b>150s</b><span>then sudden death, then a draw</span></div>
			</div>
			<p class="warn-line">
				Friendly fire is on. Your bullets pass through your own tanks &mdash; but they
				damage your own bases, and an airstrike hits whoever is standing there,
				including you.
			</p>
		</section>

		<!-- ------------------------------------------------------------- cta -->
		<section class="tail">
			<h2>Ready?</h2>
			<p class="muted">
				The guide has everything: the rules, the two functions to write, and the
				templates.
			</p>
			<div class="cta">
				<RouterLink to="/guide" class="btn">Start here</RouterLink>
				<RouterLink v-if="currentUser" :to="'/u/' + currentUser.uid" class="btn ghost-btn">
					Upload a bot
				</RouterLink>
			</div>
		</section>
	</div>
</template>

<style scoped>
.home { padding-top: 8px; }
section { margin-bottom: 46px; }

/* ---------------------------------------------------------------- hero */
.hero {
	display: grid;
	/* The replay side is wider: it is the thing worth looking at. */
	grid-template-columns: 1fr 1.15fr;
	gap: 30px;
	align-items: center;
	padding: 30px 0 10px;
}

.badge {
	display: inline-flex; align-items: center; gap: 7px;
	font-size: 12px; font-weight: 600; letter-spacing: .3px;
	color: var(--muted); border: 1px solid var(--line);
	background: var(--panel); padding: 5px 11px; border-radius: 999px;
}
.badge.live { color: var(--team2); border-color: rgba(62,196,109,.35); }
.badge.live i {
	width: 7px; height: 7px; border-radius: 50%; background: var(--team2);
	box-shadow: 0 0 0 0 rgba(62,196,109,.6);
	animation: pulse 1.8s infinite;
}
@keyframes pulse {
	70% { box-shadow: 0 0 0 7px rgba(62,196,109,0); }
	100% { box-shadow: 0 0 0 0 rgba(62,196,109,0); }
}

h1.big {
	font-size: 44px; line-height: 1.08; letter-spacing: -.5px;
	margin: 16px 0 14px; font-weight: 800;
}
.lede { color: var(--muted); font-size: 15.5px; margin: 0 0 22px; max-width: 44ch; }

.cta { display: flex; gap: 10px; flex-wrap: wrap; }
.btn { display: inline-block; text-decoration: none; }
.btn:hover { text-decoration: none; filter: brightness(1.07); }
.btn.ghost-btn {
	background: transparent; color: var(--text); border: 1px solid var(--line);
}
.btn.ghost-btn:hover { background: var(--panel-2); filter: none; }

.langs { margin: 20px 0 0; font-size: 13px; display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.langs .mono {
	border: 1px solid var(--line); background: var(--panel);
	padding: 3px 9px; border-radius: 6px; color: var(--text);
}

/* -------------------------------------------------------------- screen */
.screen {
	background: var(--panel); border: 1px solid var(--line);
	border-radius: 12px; overflow: hidden;
	box-shadow: 0 24px 60px rgba(0,0,0,.45);
}
.screen-bar {
	display: flex; align-items: center; gap: 9px;
	padding: 9px 12px; border-bottom: 1px solid var(--line);
	background: var(--panel-2); font-size: 13px;
}
.screen-bar .dot {
	width: 8px; height: 8px; border-radius: 50%; background: var(--accent);
	flex: none;
}
.screen-bar .who { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.screen-bar .spacer { flex: 1; }
button.tiny { padding: 3px 10px; font-size: 12px; background: transparent; color: var(--muted); border: 1px solid var(--line); }
button.tiny:hover { color: var(--text); }

.observer {
	display: block; width: 100%; border: 0;
	/* The Observer canvas is 1180x880 and letterboxes itself into whatever it
	   is given. Matching its aspect ratio is what keeps the black bars away. */
	aspect-ratio: 1180 / 880;
	background: #000;
}
.screen-empty { padding: 60px 20px; text-align: center; color: var(--muted); }
.screen-foot {
	display: flex; justify-content: space-between; align-items: center;
	padding: 9px 12px; border-top: 1px solid var(--line); font-size: 13px;
}

/* -------------------------------------------------------------- others */
.numbers { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }

.section-title { font-size: 19px; margin: 0 0 14px; }

.steps { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; }
.step h3 { font-size: 15px; margin: 10px 0 6px; }
.step p { color: var(--muted); font-size: 14px; margin: 0; }
.step .num {
	display: inline-flex; align-items: center; justify-content: center;
	width: 26px; height: 26px; border-radius: 7px;
	background: var(--panel-2); border: 1px solid var(--line);
	color: var(--accent); font-weight: 700; font-size: 13px;
}

.facts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
.fact {
	background: var(--panel); border: 1px solid var(--line);
	border-radius: 10px; padding: 14px;
}
.fact b { display: block; font-size: 17px; }
.fact span { color: var(--muted); font-size: 13px; }
.warn-line {
	margin: 12px 0 0; font-size: 14px; color: var(--muted);
	border-left: 2px solid var(--accent); padding-left: 12px;
}

.tail {
	text-align: center; padding: 34px 20px;
	background: var(--panel); border: 1px solid var(--line); border-radius: 12px;
}
.tail h2 { margin: 0 0 6px; font-size: 21px; }
.tail p { margin: 0 0 18px; }
.tail .cta { justify-content: center; }

/* ------------------------------------------------------------- narrow */
@media (max-width: 900px) {
	.hero { grid-template-columns: 1fr; gap: 24px; padding-top: 18px; }
	h1.big { font-size: 34px; }
	.steps, .facts { grid-template-columns: 1fr; }
	.numbers { grid-template-columns: repeat(2, 1fr); }
}
</style>
