export interface LifetimeStats {
    tanksDestroyed: number;
    tanksLost: number;
    shotsFired: number;
    shotsHit: number;
    cratesBroken: number;
    powerUpsCollected: number;
    stagesCleared: number;
    bestSurvivalWave: number;
    playedMs: number;
}

const NONE = 0;

export function noLifetimeStats(): LifetimeStats {
    return {
        tanksDestroyed: NONE, tanksLost: NONE, shotsFired: NONE, shotsHit: NONE, cratesBroken: NONE, powerUpsCollected: NONE, stagesCleared: NONE, bestSurvivalWave: NONE, playedMs: NONE,
    };
}

const FIELDS = Object.keys(noLifetimeStats()) as readonly (keyof LifetimeStats)[];

function isTotal(value: unknown): value is number {
    return typeof value === "number" && Number.isSafeInteger(value) && value >= NONE;
}

export function gained(before: number, now: number): number {
    return Math.max(NONE, now - before);
}

export function lifetimeStatsData(stats: Readonly<LifetimeStats>): LifetimeStats {
    return {...stats, playedMs: Math.round(stats.playedMs)};
}

export function lifetimeStatsOf(data: unknown): LifetimeStats | undefined {
    if (typeof data !== "object" || data === null) return undefined;
    const stats = noLifetimeStats();
    for (const field of FIELDS) {
        const value: unknown = Reflect.get(data, field);
        if (!isTotal(value)) return undefined;
        stats[field] = value;
    }
    return stats;
}
