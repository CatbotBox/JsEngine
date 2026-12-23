import type {World} from "@jsengine/engine/core";
import {saveDataOf} from "@jsengine/engine/saveData";
import {addRun} from "./lifetimeStats";
import {swarmProgressOf} from "./progress";
import type {RunRecord} from "./runTracker";
import {STATS_DOCUMENT} from "./saveDocuments";

export function recordRun(world: World, run: RunRecord): void {
    const progress = swarmProgressOf(world);
    addRun(progress.stats, run);
    progress.revision++;
    saveDataOf(world).save(STATS_DOCUMENT, progress.stats);
}
