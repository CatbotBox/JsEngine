import type {World} from "../core/world";
import {DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS, DEFAULT_SNAPSHOTS_PER_SECOND, NetworkSettings} from "./networkSettings";
import {MS_PER_SECOND} from "../math/units";

const MIN_TICKS_PER_SNAPSHOT = 1;
const TICKS_PER_SNAPSHOT_EPSILON = 1e-9;

export function ticksPerSnapshot(tickDeltaMs: number, snapshotsPerSecond: number): number {
    const validRate = Number.isFinite(snapshotsPerSecond) && snapshotsPerSecond > 0;
    if (!validRate) throw new Error(`NetworkSettings.snapshotsPerSecond must be a positive number, not ${snapshotsPerSecond}`);
    const tickRate = MS_PER_SECOND / tickDeltaMs;
    return Math.max(MIN_TICKS_PER_SNAPSHOT, Math.round(tickRate / snapshotsPerSecond + TICKS_PER_SNAPSHOT_EPSILON));
}

export function ticksPerSnapshotOf(world: World): number {
    const snapshotsPerSecond = world.resources.tryGet(NetworkSettings)?.snapshotsPerSecond ?? DEFAULT_SNAPSHOTS_PER_SECOND;
    return ticksPerSnapshot(world.loopTiming.tickDeltaMs, snapshotsPerSecond);
}

export function interpolationDelaySnapshotsOf(world: World): number {
    return world.resources.tryGet(NetworkSettings)?.interpolationDelaySnapshots ?? DEFAULT_INTERPOLATION_DELAY_SNAPSHOTS;
}
