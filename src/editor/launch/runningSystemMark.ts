import type {DebugWorld, System} from "../../engine/core";
import {optionalFeature} from "../../engine/platform";
import {runningSystemMemory, RunningSystemWriter} from "../model/runningSystem";

export interface RunningSystemScope {
    postMessage(message: unknown): void;
}

type SystemClass = System["constructor"];

function nameOf(systemClass: SystemClass): string {
    return systemClass.name;
}

export function markRunningSystem(world: DebugWorld, scope: RunningSystemScope): void {
    const memory = optionalFeature("sharedMemory", () => typeof SharedArrayBuffer === "function" ? runningSystemMemory() : undefined);
    if (memory === undefined) return;
    const writer = new RunningSystemWriter<SystemClass>(memory, message => scope.postMessage(message));
    world.updatingSystemWatcher = systemOrNone => {
        if (systemOrNone === undefined) writer.noneRunning();
        else writer.running(systemOrNone.constructor, nameOf);
    };
}
