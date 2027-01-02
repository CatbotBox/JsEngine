import type {DebugWorld, System} from "../../engine/core";
import {optionalFeature} from "../../engine/platform";
import {runningSystemMemory, RunningSystemWriter} from "../model/runningSystem";

export interface RunningSystemScope {
    postMessage(message: unknown): void;
}

interface IsolationScope {
    readonly crossOriginIsolated?: boolean;
}

type SystemClass = System["constructor"];

function nameOf(systemClass: SystemClass): string {
    return systemClass.name;
}

function canShareMemory(): boolean {
    return typeof SharedArrayBuffer === "function" && (globalThis as IsolationScope).crossOriginIsolated !== false;
}

export function markRunningSystem(world: DebugWorld, scope: RunningSystemScope): void {
    const memory = optionalFeature("sharedMemory", () => canShareMemory() ? runningSystemMemory() : undefined);
    if (memory === undefined) return;
    const writer = new RunningSystemWriter<SystemClass>(memory, message => scope.postMessage(message));
    world.updatingSystemWatcher = systemOrNone => {
        if (systemOrNone === undefined) writer.noneRunning();
        else writer.running(systemOrNone.constructor, nameOf);
    };
}
