import {App} from "../../../src/engine/core";
import {nodePlatform} from "../../../src/hosts/terminal";

const WORK_INTERVAL_MS = 50;

new App({platform: nodePlatform()}).createWorld().startLoop();
setInterval(() => undefined, WORK_INTERVAL_MS);
console.log("working");
