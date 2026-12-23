import {SAVED_AMOUNT, SAVED_COUNT, savedRecord} from "@jsengine/engine/saveData";
import type {SavedIn} from "@jsengine/engine/saveData";

export const LIFETIME_STATS = savedRecord({
    tanksDestroyed: SAVED_COUNT, tanksLost: SAVED_COUNT, shotsFired: SAVED_COUNT, shotsHit: SAVED_COUNT, cratesBroken: SAVED_COUNT, powerUpsCollected: SAVED_COUNT,
    stagesCleared: SAVED_COUNT, bestSurvivalWave: SAVED_COUNT, playedMs: SAVED_AMOUNT,
});

export type LifetimeStats = SavedIn<typeof LIFETIME_STATS>;

const NONE = 0;

export function noLifetimeStats(): LifetimeStats {
    return {
        tanksDestroyed: NONE, tanksLost: NONE, shotsFired: NONE, shotsHit: NONE, cratesBroken: NONE, powerUpsCollected: NONE, stagesCleared: NONE, bestSurvivalWave: NONE, playedMs: NONE,
    };
}

export function gained(before: number, now: number): number {
    return Math.max(NONE, now - before);
}
