import {createApp} from "vue";
import App from "./App.vue";
import {router} from "./router";
import {installGlobalErrorTracking, trackError} from "./analytics";
import "./style.css";

installGlobalErrorTracking();

const app = createApp(App);

// Vue swallows render errors into the console. Report them too - a component
// that throws while rendering shows the user a blank panel and nothing else.
app.config.errorHandler = (err, instance, info) => {
	console.error(err);
	trackError("vue:" + info, err);
};

app.use(router).mount("#app");
