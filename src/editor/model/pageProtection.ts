import {base64Of} from "../project/base64";
import type {ScriptWorkerSpawner} from "./fetchedBundleWorkers";

const REFUSED_BY_THE_POLICY = `
const attempts = [() => fetch("data:text/plain,reached"), () => import("data:text/javascript,export%20default%201")];
Promise.allSettled(attempts.map(async attempt => await attempt())).then(results => postMessage(results.every(({status}) => status === "rejected")));
`;
const CHECK_DEADLINE_MS = 10_000;

export const PROTECTION_CHECK_URL = `data:text/javascript;base64,${base64Of(REFUSED_BY_THE_POLICY)}`;

export function pageIsProtected(spawnScript: ScriptWorkerSpawner, deadlineMs: number = CHECK_DEADLINE_MS): Promise<boolean> {
    return new Promise(resolve => {
        const worker = spawnScript(PROTECTION_CHECK_URL);
        const answer = (isProtected: boolean): void => {
            clearTimeout(timer);
            worker.terminate();
            resolve(isProtected);
        };
        const timer = setTimeout(() => answer(false), deadlineMs);
        worker.addEventListener("message", ({data}) => answer(data === true));
        worker.addEventListener("error", () => answer(false));
    });
}
