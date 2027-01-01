import {ISOLATED_SCRIPT_RUNNER_URL} from "../../editor/model/isolatedBundleWorkers";
import {isAssetListingAnswer} from "./assetListingEntry";
import type {AssetListingAnswer, AssetListingRequest} from "./assetListingEntry";

const DEADLINE_MS = 60_000;
const UNREADABLE_ANSWER = "the project's code answered with something else than a list of files";
const NO_ANSWER = "the project's code did not finish within a minute";
const MODULE_WORKER: WorkerOptions = {type: "module"};

export function listAssetsIsolated(listingCode: string, request: AssetListingRequest): Promise<AssetListingAnswer> {
    const worker = new Worker(ISOLATED_SCRIPT_RUNNER_URL, MODULE_WORKER);
    return new Promise<AssetListingAnswer>(answer => {
        setTimeout(() => answer({error: NO_ANSWER}), DEADLINE_MS);
        worker.onmessage = ({data}: MessageEvent<unknown>) => answer(isAssetListingAnswer(data) ? data : {error: UNREADABLE_ANSWER});
        worker.onerror = event => answer({error: event.message});
        worker.postMessage(listingCode);
        worker.postMessage(request);
    }).finally(() => worker.terminate());
}
