import {describe, expect, test} from "@jsengine/engine/testing";
import {gained, lifetimeStatsData, lifetimeStatsOf, noLifetimeStats} from "./lifetimeStats";

const SOME_STATS = {...noLifetimeStats(), tanksDestroyed: 12, shotsFired: 40, shotsHit: 15, bestSurvivalWave: 6, playedMs: 61_000};

describe("lifetime stats", () => {
    test("start at zero", () => {
        expect(Object.values(noLifetimeStats()).every(total => total === 0)).toBe(true);
    });

    test("add what a count gained and nothing when it starts over", () => {
        expect([gained(3, 5), gained(5, 5), gained(5, 0)]).toEqual([2, 0, 0]);
    });

    test("read back what they write, with whole milliseconds", () => {
        expect(lifetimeStatsOf(JSON.parse(JSON.stringify(lifetimeStatsData(SOME_STATS))))).toEqual(SOME_STATS);
        expect(lifetimeStatsData({...SOME_STATS, playedMs: 16.7}).playedMs).toBe(17);
    });

    test("refuse damaged data", () => {
        const damaged: readonly unknown[] = [undefined, null, 3, "stats", [], {}, {...SOME_STATS, shotsHit: undefined}, {...SOME_STATS, shotsFired: "40"}, {...SOME_STATS, tanksLost: -1},
            {...SOME_STATS, cratesBroken: 1.5}, {...SOME_STATS, playedMs: null}];
        expect(damaged.map(lifetimeStatsOf)).toEqual(damaged.map(() => undefined));
    });
});
