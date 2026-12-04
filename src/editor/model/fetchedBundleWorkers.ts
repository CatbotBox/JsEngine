import {responseFailure} from "../project/httpFetch";
import type {HttpFetch} from "../project/httpFetch";
import {DeferredProjectWorker} from "./deferredProjectWorker";
import type {ProjectWorker, ProjectWorkerFactory} from "./projectWorker";

export type ScriptWorkerSpawner = (scriptUrl: string) => ProjectWorker;

export interface ScriptObjectUrls {
    createObjectURL(script: Blob): string;
    revokeObjectURL(url: string): void;
}

const SCRIPT_CONTENT_TYPE = "text/javascript";
const NO_STORE: RequestCache = "no-store";

async function fetchedScript(fetch: HttpFetch, workerUrl: string): Promise<Blob> {
    const response = await fetch(workerUrl, {cache: NO_STORE});
    if (!response.ok) throw new Error(`could not fetch the editor worker ${workerUrl}: ${(await responseFailure(response)).message}`);
    return new Blob([await response.arrayBuffer()], {type: SCRIPT_CONTENT_TYPE});
}

export function fetchedBundleWorkers(fetch: HttpFetch, spawnScript: ScriptWorkerSpawner, objectUrls: ScriptObjectUrls = URL): ProjectWorkerFactory {
    return workerUrl => {
        let scriptUrl: string | undefined;
        const spawning = fetchedScript(fetch, workerUrl).then(script => {
            const objectUrl = scriptUrl = objectUrls.createObjectURL(script);
            try {
                return spawnScript(objectUrl);
            } catch (error) {
                objectUrls.revokeObjectURL(objectUrl);
                throw error;
            }
        });
        return new DeferredProjectWorker(spawning, () => {
            if (scriptUrl !== undefined) objectUrls.revokeObjectURL(scriptUrl);
        });
    };
}
