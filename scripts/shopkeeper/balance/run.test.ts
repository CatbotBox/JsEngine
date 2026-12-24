import {describe, expect, test} from "../../../src/engine/testing/harness";
import {playRun} from "./run";
import {FairHabit, PolicyKind, RunOutcome} from "./runTypes";
import type {RunResult} from "./runTypes";
import {groupSummaryOf} from "./stats";
import type {GroupSummary} from "./stats";

const NORMAL = 1;
const FIRST_SEED = 1;
const RUNS = 10;
const MAX_DAYS = 60;
const NO_OVERRIDES = [] as const;
const ANY_UPGRADE = null;
const HERB_SUPPLIER = "Herb supplier";
const SAFE_DAYS = 4;
const READER_WON_PERCENT = 90;
const FASTEST_MEDIAN_DAYS = 10;
const SLOWEST_MEDIAN_DAYS = 16;
const NOTHING = 0;
const MANY_RUNS_TEST_TIMEOUT_MS = 30_000;

function played(policy: PolicyKind, seed: number, allowedUpgradesOrNullForAll: readonly string[] | null = ANY_UPGRADE): Promise<RunResult> {
    return playRun({label: policy, settings: {seed, difficulty: NORMAL, policy, allowedUpgradesOrNullForAll, fairHabit: FairHabit.Own, maxDays: MAX_DAYS, overrides: NO_OVERRIDES}});
}

async function playedSeeds(policy: PolicyKind): Promise<RunResult[]> {
    const results: RunResult[] = [];
    for (let seed = FIRST_SEED; seed < FIRST_SEED + RUNS; seed++) results.push(await played(policy, seed));
    return results;
}

async function summaryOf(policy: PolicyKind): Promise<GroupSummary> {
    return groupSummaryOf(await playedSeeds(policy));
}

describe("shopkeeper balance runs", () => {
    test("the same seed plays the same run", async () => {
        const first = await played(PolicyKind.Skilled, FIRST_SEED);
        await played(PolicyKind.Novice, FIRST_SEED);
        expect(await played(PolicyKind.Skilled, FIRST_SEED)).toEqual(first);
        expect(first.error).toBe(null);
    });

    test("a run buys only the upgrades it is allowed", async () => {
        const run = await played(PolicyKind.Skilled, FIRST_SEED, [HERB_SUPPLIER]);
        expect(run.upgrades.map(({name}) => name)).toEqual([HERB_SUPPLIER]);
    });

    test("on Normal, taking every first offer ends in bankruptcy, but not in the first days", async () => {
        const runs = await playedSeeds(PolicyKind.Accepter);
        expect(runs.every(run => run.outcome === RunOutcome.Bankrupt && run.days > SAFE_DAYS && run.counts.asks === NOTHING)).toBe(true);
    }, MANY_RUNS_TEST_TIMEOUT_MS);

    test("on Normal, reading people wins, and sooner than one good answer for each manner", async () => {
        const reader = await summaryOf(PolicyKind.Reader), book = await summaryOf(PolicyKind.Book);
        expect(reader.wonPercent >= READER_WON_PERCENT && reader.daysToDeed.p50 >= FASTEST_MEDIAN_DAYS && reader.daysToDeed.p50 <= SLOWEST_MEDIAN_DAYS).toBe(true);
        expect(book.daysToDeed.p50 > reader.daysToDeed.p50).toBe(true);
    }, MANY_RUNS_TEST_TIMEOUT_MS);

    test("on Normal, saving without any upgrade never buys the deed", async () => {
        const saver = await summaryOf(PolicyKind.Saver);
        expect(saver.wonPercent).toBe(NOTHING);
        expect(saver.upgradesBought).toBe(NOTHING);
    }, MANY_RUNS_TEST_TIMEOUT_MS);
});
