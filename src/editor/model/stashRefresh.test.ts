import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {CHEAP_STASH_MS, STASH_AFTER_QUIET_MS, STASH_AT_LATEST_AFTER_MS, STASH_CHECK_INTERVAL_MS, STASH_TIME_SHARE, StashRefresh} from "./stashRefresh";
import type {StashTaken} from "./stashRefresh";

const EXPENSIVE_STASH_MS = 100;
const LONG_MS = 60_000;

describe("keeping the shown scene's stash fresh", () => {
    let nowMs: number;
    let changes: number;
    let ready: boolean;
    let costMs: number;
    let takenAtMs: number[];
    let answer: (() => Promise<StashTaken | undefined>) | undefined;
    let refresh: StashRefresh;

    beforeEach(() => {
        nowMs = 0;
        changes = 0;
        ready = true;
        costMs = 0;
        takenAtMs = [];
        answer = undefined;
        refresh = new StashRefresh({
            changes: () => changes,
            ready: () => ready,
            take: () => {
                takenAtMs.push(nowMs);
                return answer?.() ?? Promise.resolve({changes, costMs});
            },
        }, () => nowMs);
    });

    async function pass(durationMs: number, edit: () => void = () => undefined): Promise<void> {
        for (const endMs = nowMs + durationMs; nowMs < endMs;) {
            nowMs += STASH_CHECK_INTERVAL_MS;
            edit();
            refresh.check();
            await Promise.resolve();
            await new Promise(resolve => setTimeout(resolve, 0));
        }
    }

    test("a stash is taken once editing pauses, and not again until the next change", async () => {
        await pass(STASH_AFTER_QUIET_MS);
        await pass(STASH_AFTER_QUIET_MS);
        expect(takenAtMs.length).toBe(1);
        await pass(LONG_MS / 10);
        expect(takenAtMs.length).toBe(1);
        const editedAtMs = nowMs + STASH_CHECK_INTERVAL_MS;
        changes++;
        await pass(LONG_MS / 10);
        expect(takenAtMs.slice(1)).toEqual([editedAtMs + STASH_AFTER_QUIET_MS]);
    });

    test("editing without a pause is kept every so often", async () => {
        await pass(3 * STASH_AT_LATEST_AFTER_MS, () => changes++);
        expect(takenAtMs.length).toBe(2);
        expect(takenAtMs[1] - takenAtMs[0] <= STASH_AT_LATEST_AFTER_MS + STASH_CHECK_INTERVAL_MS).toBe(true);
    });

    test("an expensive stash takes a small share of the time, a cheap one is not held back", async () => {
        costMs = EXPENSIVE_STASH_MS;
        const spacingMs = EXPENSIVE_STASH_MS / STASH_TIME_SHARE;
        await pass(4 * spacingMs, () => changes++);
        expect(takenAtMs.length).toBe(4);
        expect(takenAtMs.slice(1).every((atMs, index) => atMs - takenAtMs[index] >= spacingMs)).toBe(true);
        costMs = CHEAP_STASH_MS;
        await pass(spacingMs, () => changes++);
        takenAtMs = [];
        await pass(spacingMs, () => changes++);
        expect(takenAtMs.length >= spacingMs / (STASH_AT_LATEST_AFTER_MS + STASH_CHECK_INTERVAL_MS) - 1).toBe(true);
    });

    test("after a save or in a game that was started again, the pause after an expensive stash is over", async () => {
        costMs = EXPENSIVE_STASH_MS;
        for (const over of [() => refresh.soon(), () => refresh.forget()]) {
            over();
            changes++;
            await pass(STASH_AFTER_QUIET_MS + STASH_CHECK_INTERVAL_MS);
            expect(takenAtMs.length).toBe(1);
            takenAtMs = [];
            changes++;
            await pass(STASH_AT_LATEST_AFTER_MS);
            expect(takenAtMs).toEqual([]);
            over();
            await pass(STASH_CHECK_INTERVAL_MS);
            expect(takenAtMs.length).toBe(1);
            takenAtMs = [];
        }
    });

    test("nothing is taken while the scene cannot be, and it is caught up on once it can", async () => {
        ready = false;
        await pass(STASH_AT_LATEST_AFTER_MS);
        await refresh.flush();
        expect(takenAtMs).toEqual([]);
        ready = true;
        await pass(STASH_CHECK_INTERVAL_MS);
        expect(takenAtMs.length).toBe(1);
    });

    test("a flush takes what is not kept yet at once, after a stash already being taken", async () => {
        let finish: (taken: StashTaken) => void = () => undefined;
        answer = () => new Promise(resolve => finish = resolve);
        const first = refresh.flush();
        await Promise.resolve();
        changes++;
        const second = refresh.flush();
        answer = undefined;
        finish({changes: 0, costMs});
        await first;
        await second;
        expect(takenAtMs.length).toBe(2);
        await refresh.flush();
        expect(takenAtMs.length).toBe(2);
        refresh.forget();
        await refresh.flush();
        expect(takenAtMs.length).toBe(3);
    });
});
