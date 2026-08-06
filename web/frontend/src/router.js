import {createRouter, createWebHistory} from "vue-router";

import MatchesView from "./views/MatchesView.vue";
import BotsView from "./views/BotsView.vue";
import WatchView from "./views/WatchView.vue";
import StatsView from "./views/StatsView.vue";

export const router = createRouter({
	history: createWebHistory(),
	routes: [
		{path: "/", name: "matches", component: MatchesView},
		{path: "/bots", name: "bots", component: BotsView},
		{path: "/watch/:id", name: "watch", component: WatchView, props: true},
		{path: "/stats", name: "stats", component: StatsView}
	]
});
