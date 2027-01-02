import {base64Of} from "../project/base64";
import {responseFailure} from "../project/httpFetch";
import type {HttpFetch} from "../project/httpFetch";
import {DeferredProjectWorker} from "./deferredProjectWorker";
import type {ScriptWorkerSpawner} from "./fetchedBundleWorkers";
import type {ProjectWorkerFactory} from "./projectWorker";
import {SizeCheckedWorker} from "./sizeCheckedWorker";

const NO_STORE: RequestCache = "no-store";

const SCRIPT_RUNNER = `
const held = [];
let started = false;
function hold(event) {
    event.stopImmediatePropagation();
    if (started) held.push(event);
    else {
        started = true;
        void run(event.data);
    }
}
async function run(script) {
    const url = URL.createObjectURL(new Blob([script], {type: "text/javascript"}));
    try {
        await import(url);
    } catch (error) {
        setTimeout(() => { throw error; });
        return;
    } finally {
        URL.revokeObjectURL(url);
    }
    removeEventListener("message", hold);
    for (const {data, ports} of held) dispatchEvent(new MessageEvent("message", {data, ports: [...ports]}));
}
addEventListener("message", hold);
`;

export const ISOLATED_SCRIPT_RUNNER_URL = `data:text/javascript;base64,${base64Of(SCRIPT_RUNNER)}`;

async function scriptText(fetch: HttpFetch, workerUrl: string, baseUrl: string): Promise<string> {
    const response = await fetch(workerUrl, {cache: NO_STORE});
    if (!response.ok) throw new Error(`could not read the game's code ${workerUrl}: ${(await responseFailure(response)).message}`);
    return `${await response.text()}\n//# sourceURL=${new URL(workerUrl, baseUrl).href}\n`;
}

export function isolatedBundleWorkers(fetch: HttpFetch, baseUrl: string, spawnScript: ScriptWorkerSpawner): ProjectWorkerFactory {
    return workerUrl => new DeferredProjectWorker(scriptText(fetch, workerUrl, baseUrl).then(script => {
        const worker = new SizeCheckedWorker(spawnScript(ISOLATED_SCRIPT_RUNNER_URL));
        worker.postMessage(script);
        return worker;
    }));
}
