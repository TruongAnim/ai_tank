import {createRouter, createWebHistory} from "vue-router";

import {trackPageView} from "./analytics";
import HomeView from "./views/HomeView.vue";
import MatchesView from "./views/MatchesView.vue";
import BotsView from "./views/BotsView.vue";
import WatchView from "./views/WatchView.vue";
import StatsView from "./views/StatsView.vue";
import GuideView from "./views/GuideView.vue";
import ProfileView from "./views/ProfileView.vue";

// "/" is the front door for someone who has never seen this before. The header
// tabs are the arena itself. Anything about one person lives under /u/<uid>,
// which is also where you manage your own bots.
export const router = createRouter({
	history: createWebHistory(),
	routes: [
		{path: "/", name: "home", component: HomeView},
		{path: "/matches", name: "matches", component: MatchesView},
		{path: "/bots", name: "bots", component: BotsView},
		{path: "/stats", name: "stats", component: StatsView},
		{path: "/guide", name: "guide", component: GuideView},
		{path: "/watch/:id", name: "watch", component: WatchView, props: true},
		{path: "/u/:uid", name: "profile", component: ProfileView, props: true}
	],
	scrollBehavior() {
		return {top: 0};
	}
});

// Firebase reports one page_view when the page loads and never again. Every
// navigation after that is a route change, not a load, so without this the
// whole site looks like one visit to whichever page someone opened first.
router.afterEach((to) => {
	trackPageView(to.fullPath, to.name);
});
