import type {World} from "@jsengine/engine/core";
import {addRun} from "./lifetimeStats";
import {saveDataOf, swarmProgressOf} from "./progress";
import type {RunRecord} from "./runTracker";
import {STATS_DOCUMENT} from "./saveDocuments";

export function recordRun(world: World, run: RunRecord): void {
    const progress = swarmProgressOf(world);
    addRun(progress.stats, run);
    progress.revision++;
    saveDataOf(world).save(STATS_DOCUMENT, progress.stats);
}
