<script setup>
import {ref, onMounted} from "vue";
import {RouterLink} from "vue-router";
import {api} from "../api";
import {track} from "../analytics";

const downloads = ref([]);

onMounted(async () => {
	try {
		downloads.value = (await api.downloads()).downloads;
	} catch (err) {
		// The links below are static paths anyway; only the labels are lost.
	}
});

function get(id) {
	return downloads.value.find((d) => d.id === id) || {url: "/api/downloads/" + id};
}

// Which template people actually take is the one thing this page can tell you
// that the match records cannot.
function tookDownload(id) {
	track("download_template", {template: id});
}
</script>

<template>
	<div class="guide">
		<h1>How this works</h1>
		<p class="sub">Everything you need to write a bot and put it in the arena.</p>

		<!-- ---------------------------------------------------------- what -->
		<h2>The game</h2>
		<p>
			Two bots fight a tank battle on a 20&times;20 map. Each side gets
			<strong>four tanks</strong> and <strong>three bases</strong>: one main base and two
			side bases. You do not play it yourself &mdash; you write a program, and your
			program plays it.
		</p>
		<p>
			A match lasts up to two and a half minutes and the server decides who won.
			Nobody clicks anything while it runs.
		</p>

		<div class="note">
			<strong>The server is the referee.</strong> It owns the map, moves everything and
			resolves every collision. Your bot only sends intentions &mdash; turn, move,
			shoot &mdash; and the server decides what actually happens.
		</div>

		<!-- ---------------------------------------------------------- loop -->
		<h2>How a match runs</h2>
		<p>
			The server ticks <strong>ten times a second</strong>. On every tick it sends your
			bot the state of the world, then asks for your orders:
		</p>
		<pre>server                              your bot
  |-- state of everything --------->|
  |-- "your move" ----------------->|   Update() runs here
  |<-- orders for your four tanks --|
  |                                 |
  ... 10 times a second, for up to 150 seconds</pre>
		<p>
			So <strong>your code has 100 milliseconds per tick</strong>. That is a lot for
			ordinary decisions, but a bot that thinks too long simply misses the tick: the
			server does not wait, and your tanks do nothing that loop. What you see in the
			viewer is smoothed to 60 FPS &mdash; the simulation underneath is still ten steps
			a second.
		</p>

		<!-- --------------------------------------------------------- rules -->
		<h2>The rules, briefly</h2>

		<h3>Tanks</h3>
		<p>You pick any four, in any combination, at the start of a match.</p>
		<div class="scroller">
			<table>
				<thead>
					<tr><th>Type</th><th>HP</th><th>Speed</th><th>Damage</th><th>Cooldown</th><th>Feel</th></tr>
				</thead>
				<tbody>
					<tr><td>Light</td><td>80</td><td>0.5</td><td>50</td><td>2.0s</td><td>Fast, fragile, hits hard but rarely</td></tr>
					<tr><td>Medium</td><td>110</td><td>0.25</td><td>40</td><td>1.2s</td><td>The all-rounder, best raw damage</td></tr>
					<tr><td>Heavy</td><td>170</td><td>0.2</td><td>7</td><td>0.2s</td><td>Slow and tough, a constant stream</td></tr>
				</tbody>
			</table>
		</div>
		<p class="muted">
			The three are balanced to similar damage per second, so the choice is about how
			you want to play, not which is strongest.
		</p>

		<h3>Winning</h3>
		<ul>
			<li>Destroy the enemy <strong>main base</strong>, or all four enemy tanks.</li>
			<li>After 120 seconds, whoever has more bases standing wins.</li>
			<li>Still level? <strong>Sudden death</strong>: every destructible wall is removed
				and the first team to destroy any base wins.</li>
			<li>Still level after 150 seconds: a draw.</li>
		</ul>

		<h3>Power-ups</h3>
		<p>
			One spawns on a bridge every 30 seconds. You pick it up by having
			<strong>more tanks standing on it</strong> than the enemy does. Both kinds land
			one second after you call them, which is enough warning for an alert opponent to
			drive away.
		</p>
		<ul>
			<li><strong>Airstrike</strong> &mdash; 60 damage in a radius of 3.</li>
			<li><strong>EMP</strong> &mdash; freezes tanks for 4 seconds in a radius of 3.</li>
		</ul>

		<div class="warn">
			<strong>Everything is friendly fire except your own tanks.</strong> Your bullets
			pass through your tanks, but they <em>damage your own bases</em>, and an airstrike
			or EMP hits whoever is standing there &mdash; including you. The most common way a
			first bot loses is shooting its own base down.
		</div>

		<!-- ---------------------------------------------------------- code -->
		<h2>Writing a bot</h2>
		<p>
			Download a template below. Almost all of it is protocol plumbing you can ignore.
			<strong>You implement two functions, both at the bottom of the file.</strong>
		</p>

		<h3>1. <code>OnPlaceTankRequest()</code></h3>
		<p>Called once, before the match. Choose four tanks and where they start.</p>
		<pre>function OnPlaceTankRequest() {
    PlaceTank(TANK_HEAVY,  5, 10);   // type, x, y
    PlaceTank(TANK_MEDIUM, 4,  8);
    PlaceTank(TANK_LIGHT,  3, 14);
    PlaceTank(TANK_LIGHT,  6,  4);
    SendCommand();                   // leave this
}</pre>
		<p class="muted">
			Coordinates must be whole numbers. TEAM_1 places on the left
			(<code>x &le; 7</code>), TEAM_2 on the right (<code>x &ge; 14</code>). A tank
			placed on a wall, a base or another tank is rejected.
		</p>

		<h3>2. <code>Update()</code></h3>
		<p>Called ten times a second. This is your bot.</p>
		<pre>function Update() {
    for (var i = 0; i &lt; NUMBER_OF_TANK; i++) {
        var tank = GetMyTank(i);
        if (tank == null || tank.m_HP == 0) continue;

        // decide something better than this
        CommandTank(i, DIRECTION_RIGHT, true, true);
        //          id, turn,           move, shoot
    }
    SendCommand();                   // leave this
}</pre>
		<p>
			A tank you do not command that loop simply does nothing that loop. Pass
			<code>null</code> as the direction to keep facing the way it already is.
		</p>

		<h3>What you can see</h3>
		<div class="scroller">
			<table>
				<thead><tr><th>Function</th><th>Gives you</th></tr></thead>
				<tbody>
					<tr><td><code>GetMyTank(id)</code></td><td>Your tank: position, HP, direction, cooldown</td></tr>
					<tr><td><code>GetEnemyTank(id)</code></td><td>The same for the enemy</td></tr>
					<tr><td><code>GetTileAt(x, y)</code></td><td>Ground, water, wall, destructible wall or base</td></tr>
					<tr><td><code>GetObstacleList()</code></td><td>Every wall, with its remaining HP</td></tr>
					<tr><td><code>GetPowerUpList()</code></td><td>Power-ups currently on the map</td></tr>
					<tr><td><code>GetIncomingStrike()</code></td><td>Strikes in the air and where they will land</td></tr>
					<tr><td><code>HasAirstrike()</code> / <code>HasEMP()</code></td><td>What is in your inventory</td></tr>
				</tbody>
			</table>
		</div>

		<h3>What you can do</h3>
		<div class="scroller">
			<table>
				<thead><tr><th>Function</th><th>Does</th></tr></thead>
				<tbody>
					<tr><td><code>CommandTank(id, turn, move, shoot)</code></td><td>Orders one tank for this loop</td></tr>
					<tr><td><code>UseAirstrike(x, y)</code></td><td>Calls a strike, landing one second later</td></tr>
					<tr><td><code>UseEMP(x, y)</code></td><td>Same, but freezes instead of damaging</td></tr>
				</tbody>
			</table>
		</div>

		<div class="note">
			Keep the code above those two functions as it is. It speaks the protocol, and the
			server rejects anything malformed anyway &mdash; there is nothing to gain by
			changing it, and a bot that cannot connect forfeits.
		</div>

		<!-- ----------------------------------------------------- downloads -->
		<h2>Download a template</h2>
		<div class="grid dl">
			<a class="card dl-card" :href="get('javascript-bot').url" @click="tookDownload('javascript-bot')">
				<div class="dl-lang">Javascript</div>
				<div class="dl-file">Client.js</div>
				<p class="muted">One file. Needs Node.js. Nothing to install.</p>
				<span class="btn">Download</span>
			</a>

			<a class="card dl-card" :href="get('python-bot').url" @click="tookDownload('python-bot')">
				<div class="dl-lang">Python</div>
				<div class="dl-file">Client.py + PyWS</div>
				<p class="muted">Python 3.6+. No pip packages &mdash; the WebSocket
					client is in the zip.</p>
				<span class="btn">Download</span>
			</a>

			<a class="card dl-card" :href="get('cpp-template').url" @click="tookDownload('cpp-template')">
				<div class="dl-lang">C++</div>
				<div class="dl-file">Visual Studio project</div>
				<p class="muted">Windows only. Build it yourself into an
					<code>.exe</code>.</p>
				<span class="btn">Download</span>
			</a>
		</div>

		<div class="warn">
			<strong>C++ cannot be submitted yet.</strong> The arena runs
			<code>.py</code> and <code>.js</code> today. The C++ project is here so you can
			start now and build locally; uploading an <code>.exe</code> is planned.
		</div>

		<p>
			There is also the original handout the game shipped with, which goes into more
			detail on the rules:
			<a :href="get('game-rules-doc').url" @click="tookDownload('game-rules-doc')">download the rules document</a>.
		</p>

		<!-- ------------------------------------------------------- testing -->
		<h2>Test it before you upload</h2>
		<p>
			Run your bot against the sample one on your own machine first. From the project
			folder:
		</p>
		<pre>scripts/match.sh my-bot.py Bots/Javascript/Client.js</pre>
		<p>
			That plays a whole match and opens the viewer. A single match proves very little
			&mdash; the same two bots often trade wins &mdash; so to tell whether a change
			actually helped, run a batch:
		</p>
		<pre>scripts/benchmark.sh 20 my-bot.py Bots/Javascript/Client.js</pre>

		<!-- ------------------------------------------------------- arena -->
		<h2>Put it in the arena</h2>
		<ol>
			<li>Sign in, then open your profile from your name in the corner.</li>
			<li>Upload the file. Give it a name you will recognise later.</li>
			<li>Go to <RouterLink to="/bots">Bots</RouterLink>, pick your bot and an
				opponent, and press Fight.</li>
			<li>Watch it live. Late viewers still see the match from its first frame, and
				every match keeps a replay.</li>
		</ol>
		<p class="muted">
			Upload a Python bot as the single <code>Client.py</code> file &mdash; the arena
			supplies <code>PyWS</code> on its side. The same goes for
			<code>NodeWS</code> and Javascript.
		</p>

		<p class="muted" style="margin-top:34px">
			If your bot crashes on startup it forfeits, and the match page will say so. That
			almost always means it failed to run locally too, so start there.
		</p>
	</div>
</template>

<style scoped>
.guide { max-width: 760px; }
.guide h2 {
	font-size: 19px; margin: 38px 0 10px;
	padding-top: 18px; border-top: 1px solid var(--line);
}
.guide h3 { font-size: 15px; margin: 24px 0 8px; }
.guide p { margin: 10px 0; }
.guide ul, .guide ol { margin: 10px 0; padding-left: 22px; }
.guide li { margin: 5px 0; }

.guide pre {
	background: var(--panel); border: 1px solid var(--line);
	border-radius: 8px; padding: 13px 15px; overflow-x: auto;
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
	font-size: 12.5px; line-height: 1.5;
}
.guide code {
	background: var(--panel-2); border-radius: 4px; padding: 1px 5px;
	font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px;
}
.guide pre code { background: none; padding: 0; }

.scroller { overflow-x: auto; }

.note, .warn {
	border-left: 3px solid var(--accent);
	background: rgba(245, 165, 36, .07);
	padding: 12px 15px; border-radius: 0 8px 8px 0; margin: 18px 0;
	font-size: 14px;
}
.warn { border-left-color: var(--danger); background: rgba(229, 72, 77, .07); }

.dl { grid-template-columns: repeat(3, 1fr); margin: 16px 0 6px; }
.dl-card {
	display: flex; flex-direction: column; gap: 4px;
	color: var(--text); text-decoration: none;
}
.dl-card:hover { border-color: var(--accent); text-decoration: none; }
.dl-lang { color: var(--accent); font-weight: 700; font-size: 15px; }
.dl-file { font-size: 13px; }
.dl-card p { flex: 1; font-size: 13px; margin: 6px 0 12px; }
.dl-card .btn { align-self: flex-start; }

@media (max-width: 720px) {
	.dl { grid-template-columns: 1fr; }
}
</style>
