import type {World} from "../../../src/engine/core";
import {runningTasksOf} from "../../../src/engine/tasks";

const MAX_LOAD_MS = 10_000;
const NO_RUNS = 0;

function nextTurn(): Promise<void> {
    return new Promise(done => setImmediate(done));
}

export async function sceneLoadsSettled(world: World): Promise<void> {
    const tasks = runningTasksOf(world);
    const started = performance.now();
    while (tasks.runsInFlight !== NO_RUNS) {
        if (performance.now() - started > MAX_LOAD_MS) throw new Error(`Tanks did not finish loading its scene within ${MAX_LOAD_MS} ms`);
        await nextTurn();
    }
}
