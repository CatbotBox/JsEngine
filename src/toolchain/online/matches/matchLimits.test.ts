import {beforeEach, describe, expect, test} from "../../../engine/testing/harness";
import {CRASH_PAUSE_MS, CRASH_WINDOW_MS, CrashPauses, LOOKUP_ALLOWANCE, MatchLimits, START_ALLOWANCE} from "./matchLimits";

const MINUTE_SECONDS = 60;
const TEN_MINUTES_SECONDS = 600;
const PLAYER = "203.0.113.7";
const OTHER_PLAYER = "203.0.113.8";
const GAME = "tanks";

let nowMs: number;

function allowedOf(tries: number, request: (index: number) => number | undefined): number {
    return Array.from({length: tries}, (_, index) => request(index)).filter(wait => wait === undefined).length;
}

describe("the limits of matches", () => {
    let limits: MatchLimits;

    beforeEach(() => {
        nowMs = 0;
        limits = new MatchLimits(() => nowMs);
    });

    test("let each client start 4 in ten minutes and ask 30 times a minute", () => {
        expect(allowedOf(10, () => limits.secondsToWaitOrCountStart(PLAYER))).toBe(4);
        expect(allowedOf(50, () => limits.secondsToWaitOrCountLookup(PLAYER))).toBe(30);
        expect([limits.secondsToWaitOrCountStart(PLAYER), limits.secondsToWaitOrCountLookup(PLAYER)]).toEqual([TEN_MINUTES_SECONDS, MINUTE_SECONDS]);
        expect([limits.secondsToWaitOrCountStart(OTHER_PLAYER), limits.secondsToWaitOrCountLookup(OTHER_PLAYER)]).toEqual([undefined, undefined]);
    });

    test("bound all clients together, also those without an address", () => {
        expect(allowedOf(100, index => limits.secondsToWaitOrCountStart(index % 2 === 0 ? `client ${index}` : undefined))).toBe(START_ALLOWANCE.total);
        expect(allowedOf(1000, index => limits.secondsToWaitOrCountLookup(index % 2 === 0 ? `client ${index}` : undefined))).toBe(LOOKUP_ALLOWANCE.total);
        expect(limits.secondsToWaitOrCountStart(PLAYER)).toBe(TEN_MINUTES_SECONDS);
        nowMs += START_ALLOWANCE.windowMs;
        expect(limits.secondsToWaitOrCountStart(PLAYER)).toBe(undefined);
    });
});

describe("the pause of a game whose matches crash", () => {
    let pauses: CrashPauses;

    function crash(times: number, game = GAME): void {
        for (let count = 0; count < times; count++) pauses.countCrash(game);
    }

    beforeEach(() => {
        nowMs = 0;
        pauses = new CrashPauses(() => nowMs);
    });

    test("starts with the third crash in five minutes, for that game only, and ends after five minutes", () => {
        crash(2);
        expect(pauses.isPaused(GAME)).toBe(false);
        nowMs = CRASH_WINDOW_MS - 1;
        crash(1);
        expect([pauses.isPaused(GAME), pauses.isPaused("swarm")]).toEqual([true, false]);
        nowMs += CRASH_PAUSE_MS - 1;
        expect(pauses.isPaused(GAME)).toBe(true);
        nowMs++;
        expect(pauses.isPaused(GAME)).toBe(false);
        crash(2);
        expect(pauses.isPaused(GAME)).toBe(false);
    });

    test("does not start with crashes that lie further apart", () => {
        for (let count = 0; count < 10; count++) {
            crash(1);
            expect(pauses.isPaused(GAME)).toBe(false);
            nowMs += CRASH_WINDOW_MS / 2;
        }
    });
});
