import {describe, expect, test} from "@jsengine/engine/testing";
import type {GatherRules} from "../../generated/resources";
import {isEmptied, rememberEmptied} from "./emptiedHeaps";
import {gatherTicksOf, glintFromHeap, stepGathering} from "./glintChase";
import type {GatherStrike} from "./glintChase";
import {EmptiedHeaps, GlintChase, StrikeResult} from "./jobComponents";

const TICKS_PER_SECOND = 60;
const BONUS = 0.25;
const HEAP = 7;
const CORE_UNITS = 3;
const RULES: GatherRules = {
    betweenStrikesMs: 700, strikesEachHeap: 8, heapReturnsAfterMs: 30000, steamShortens: 0.5, scrapEachStrike: 4, loosensEachStrike: 20, loosensPiece: 100, standsAfterStrikeMs: 70, standsAfterPerfectMs: 110,
    glintAppearsAfterMs: 150, glintBestAfterMs: 650, perfectWithinMs: 100, glintLingersMs: 1500, glintReachUnits: 3,
};
const TICKS = gatherTicksOf(RULES, TICKS_PER_SECOND);

interface Hand {
    readonly isHeld: boolean;
    readonly isPressed: boolean;
    readonly atGlint: boolean;
}

const HOLDING: Hand = {isHeld: true, isPressed: false, atGlint: true};
const RESTING: Hand = {isHeld: false, isPressed: false, atGlint: true};

function strikesDuring(ticks: number, handAt: (tick: number, chase: GlintChase) => Hand): GatherStrike[] {
    const chase = new GlintChase(), strikes: GatherStrike[] = [];
    for (let tick = 1; tick <= ticks; tick++) {
        const {atGlint, ...hand} = handAt(tick, chase), {x, y} = glintFromHeap(chase, CORE_UNITS), side = atGlint ? 1 : -1;
        const struck = stepGathering(chase, {tick, heap: HEAP, ...hand, xFromHeap: x * side, yFromHeap: y * side, coreUnits: CORE_UNITS}, RULES, TICKS, BONUS);
        if (struck !== undefined) strikes.push(struck);
    }
    return strikes;
}

const scrapOf = (strikes: readonly GatherStrike[]): number => strikes.reduce((sum, {scrap}) => sum + scrap, 0);
const piecesOf = (strikes: readonly GatherStrike[]): number => strikes.reduce((sum, {pieces}) => sum + pieces, 0);
const pressesAtBest = (atGlint: boolean) => (tick: number, chase: GlintChase): Hand => {
    const isBest = tick === chase.shownTick + TICKS.best;
    return {isHeld: isBest, isPressed: isBest, atGlint};
};

describe("gathering", () => {
    test("holding the button works steadily, never gets a bonus and never fails", () => {
        const strikes = strikesDuring(10 * TICKS.betweenStrikes, () => HOLDING);
        expect([strikes.length, scrapOf(strikes), piecesOf(strikes)]).toEqual([10, 40, 2]);
        expect(strikes.every(({result}) => result === StrikeResult.Good)).toBe(true);
    });

    test("a press as the ring closes, beside the glint, gives a quarter more", () => {
        const strikes = strikesDuring(600, pressesAtBest(true)).slice(0, 4);
        expect([strikes.every(({result}) => result === StrikeResult.Perfect), scrapOf(strikes), piecesOf(strikes)]).toEqual([true, 20, 1]);
    });

    test("the same press on the wrong side of the heap is an ordinary strike", () => {
        expect(strikesDuring(200, pressesAtBest(false)).every(({result}) => result === StrikeResult.Good)).toBe(true);
    });

    test("pressing as fast as one can is no faster than holding", () => {
        const mashing = strikesDuring(600, tick => ({isHeld: tick % 2 === 0, isPressed: tick % 2 === 0, atGlint: false}));
        expect(mashing.length <= strikesDuring(600, () => HOLDING).length).toBe(true);
    });

    test("nothing happens without the button, and the glint wanders", () => {
        const directions = new Set<number>();
        expect(strikesDuring(600, (_, chase) => {
            directions.add(chase.direction);
            return RESTING;
        })).toEqual([]);
        expect(directions.size).toBeGreaterThan(3);
    });

    test("the eighth strike empties the heap", () => {
        expect(strikesDuring(8 * TICKS.betweenStrikes, () => HOLDING).map(({emptiesHeap}) => emptiesHeap)).toEqual([false, false, false, false, false, false, false, true]);
    });
});

test("an emptied heap comes back, and the one that is due soonest makes room for a fifth", () => {
    const emptied = new EmptiedHeaps();
    [11, 12, 13, 14].forEach((heap, index) => rememberEmptied(emptied, heap, 100 + index));
    expect([11, 14, 15].map(heap => isEmptied(emptied, heap, 99))).toEqual([true, true, false]);
    expect(isEmptied(emptied, 11, 100)).toBe(false);
    rememberEmptied(emptied, 15, 200);
    expect([11, 12, 15].map(heap => isEmptied(emptied, heap, 99))).toEqual([false, true, true]);
});
