import {defineConfig} from "vite";
import vue from "@vitejs/plugin-vue";

// During development the Vue dev server proxies everything that belongs to the
// backend, so the app can be written as if it were all one origin - which is
// exactly how it is served in production.
export default defineConfig({
	plugins: [vue()],
	server: {
		port: 5173,
		proxy: {
			"/api": "http://127.0.0.1:8080",
			"/replays": "http://127.0.0.1:8080",
			"/Observer": "http://127.0.0.1:8080"
		}
	},
	build: {
		outDir: "dist"
	}
});
