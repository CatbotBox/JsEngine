import {relayedFetchOver} from "../project/relayedFetch";
import type {FetchRelayPort} from "../project/relayedFetch";
import {fetchedBundleWorkers} from "./fetchedBundleWorkers";
import type {ScriptWorkerSpawner} from "./fetchedBundleWorkers";
import type {ProjectWorldHost} from "./projectWorldSession";

export const RELAYED_HOST_HAS_NO_CANVAS = "this editor reaches its project server through the editor that launched it and has no canvas for a gpu world";

function noCanvas(): OffscreenCanvas {
    throw new Error(RELAYED_HOST_HAS_NO_CANVAS);
}

export function relayedProjectWorldHost(launcher: FetchRelayPort, spawnScript: ScriptWorkerSpawner): ProjectWorldHost {
    const fetch = relayedFetchOver(launcher);
    return {fetch, spawnWorker: fetchedBundleWorkers(fetch, spawnScript), createCanvas: noCanvas};
}
