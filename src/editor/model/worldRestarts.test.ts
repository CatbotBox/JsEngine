import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {REPEATED_FAILURE_MS, WorldRestarts} from "./worldRestarts";

const SETTLED_AT_MS = 50_000;
const SOON_MS = SETTLED_AT_MS + REPEATED_FAILURE_MS - 1;
const MUCH_LATER_MS = SETTLED_AT_MS + REPEATED_FAILURE_MS;

describe("what a game that stopped is started again from", () => {
    let restarts: WorldRestarts;

    beforeEach(() => {
        restarts = new WorldRestarts();
    });

    test("the latest kept scene, then the older one if it stops again soon, then nothing", () => {
        expect(restarts.afterEditingFailed(SOON_MS)).toBe("started");
        restarts.started("started")(SETTLED_AT_MS);
        expect(restarts.afterEditingFailed(SOON_MS)).toBe("startedFromOlder");
        restarts.started("startedFromOlder")(SETTLED_AT_MS);
        expect(restarts.afterEditingFailed(SOON_MS)).toBeUndefined();
    });

    test("one that ran for a while since starts from the latest again", () => {
        restarts.started("startedFromOlder")(SETTLED_AT_MS);
        expect(restarts.afterEditingFailed(MUCH_LATER_MS)).toBe("started");
    });

    test("one that stops while its scene is still being brought back stopped soon, however long that took", () => {
        restarts.started("started");
        expect(restarts.afterEditingFailed(MUCH_LATER_MS)).toBe("startedFromOlder");
    });

    test("a scene brought back late by a game that is gone does not count for the next one", () => {
        const settled = restarts.started("started");
        restarts.started("startedFromOlder");
        settled(SETTLED_AT_MS);
        expect(restarts.afterEditingFailed(MUCH_LATER_MS)).toBeUndefined();
    });

    test("new game code begins afresh", () => {
        restarts.started("startedFromOlder")(SETTLED_AT_MS);
        restarts.forget();
        expect(restarts.afterEditingFailed(SOON_MS)).toBe("started");
    });
});
