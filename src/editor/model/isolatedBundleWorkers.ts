import {responseFailure} from "../project/httpFetch";
import type {HttpFetch} from "../project/httpFetch";
import {namedScriptAddress, scriptAddress} from "../project/namedScripts";
import {DeferredProjectWorker} from "./deferredProjectWorker";
import type {ScriptWorkerSpawner} from "./fetchedBundleWorkers";
import {GameIsolation, NOT_ISOLATED_TEXT} from "./gameIsolation";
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

const RELEASE_MESSAGES = "__jsengineReleaseMessages";
const HOLD_MESSAGES = `{const held = [], hold = event => { event.stopImmediatePropagation(); held.push(event); }; addEventListener("message", hold); globalThis.${RELEASE_MESSAGES} = () => { delete globalThis.${RELEASE_MESSAGES}; removeEventListener("message", hold); for (const {data, ports} of held) dispatchEvent(new MessageEvent("message", {data, ports: [...ports]})); };} `;

export const ISOLATED_SCRIPT_RUNNER_URL = scriptAddress(SCRIPT_RUNNER);

export function wholeScriptAddress(script: string, name: string): string {
    return namedScriptAddress(`${HOLD_MESSAGES}${script}\n;globalThis.${RELEASE_MESSAGES}();\n`, name);
}

async function scriptText(fetch: HttpFetch, workerUrl: string): Promise<string> {
    const response = await fetch(workerUrl, {cache: NO_STORE});
    if (!response.ok) throw new Error(`could not read the game's code ${workerUrl}: ${(await responseFailure(response)).message}`);
    return await response.text();
}

export function isolatedBundleWorkers(fetch: HttpFetch, baseUrl: string, spawnScript: ScriptWorkerSpawner, isolation: GameIsolation): ProjectWorkerFactory {
    return workerUrl => {
        if (isolation === GameIsolation.Missing) return new DeferredProjectWorker(Promise.reject(new Error(NOT_ISOLATED_TEXT)));
        return new DeferredProjectWorker(scriptText(fetch, workerUrl).then(script => {
            const name = new URL(workerUrl, baseUrl).href;
            if (isolation === GameIsolation.WholeScripts) return new SizeCheckedWorker(spawnScript(wholeScriptAddress(script, name)));
            const worker = new SizeCheckedWorker(spawnScript(ISOLATED_SCRIPT_RUNNER_URL));
            worker.postMessage(`${script}\n//# sourceURL=${name}\n`);
            return worker;
        }));
    };
}
