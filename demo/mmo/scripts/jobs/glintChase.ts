import {pressTimingAt, PressTiming, ticksOf} from "@jsengine/engine/interaction";
import type {GatherRules} from "../../generated/resources";
import {NO_HEAP, StrikeResult} from "./jobComponents";
import type {GlintChase} from "./jobComponents";

export const GLINT_DIRECTIONS = 24;

const FEWEST_DIRECTIONS_ON = 5;
const DIRECTION_CHOICES = 5;
const FULL_TURN_RAD = 2 * Math.PI;
const HASH_FACTOR = 0x9e3779b1;
const HASH_SHIFT = 15;
const ONE_BIT = 1;
const NO_STREAK = 0;
const NOTHING = 0;
const ONE = 1;

export interface GatherTicks {
    readonly appears: number;
    readonly best: number;
    readonly perfectWithin: number;
    readonly lingers: number;
    readonly betweenStrikes: number;
}

export interface GatherMoment {
    readonly tick: number;
    readonly heap: number;
    readonly isHeld: boolean;
    readonly isPressed: boolean;
    readonly xFromHeap: number;
    readonly yFromHeap: number;
    readonly coreUnits: number;
}

export interface FromHeap {
    readonly x: number;
    readonly y: number;
}

export interface RhythmStrike {
    readonly result: StrikeResult;
    readonly at: FromHeap;
}

export interface GatherStrike extends RhythmStrike {
    readonly scrap: number;
    readonly pieces: number;
    readonly emptiesHeap: boolean;
}

export function gatherTicksOf(rules: GatherRules, ticksPerSecond: number): GatherTicks {
    const ticks = (milliseconds: number): number => ticksOf(milliseconds, ticksPerSecond);
    return {appears: ticks(rules.glintAppearsAfterMs), best: ticks(rules.glintBestAfterMs), perfectWithin: ticks(rules.perfectWithinMs), lingers: ticks(rules.glintLingersMs), betweenStrikes: ticks(rules.betweenStrikesMs)};
}

export function glintFromHeap({direction}: Pick<GlintChase, "direction">, coreUnits: number): FromHeap {
    const angle = direction / GLINT_DIRECTIONS * FULL_TURN_RAD;
    return {x: Math.cos(angle) * coreUnits, y: Math.sin(angle) * coreUnits};
}

function scrambled(heap: number, glint: number): number {
    const mixed = Math.imul(heap ^ Math.imul(glint, HASH_FACTOR), HASH_FACTOR);
    return (mixed ^ mixed >>> HASH_SHIFT) >>> NOTHING;
}

function moveGlint(chase: GlintChase, shownTick: number): void {
    chase.glint++;
    const dice = scrambled(chase.heap, chase.glint), turns = (dice & ONE_BIT) === ONE_BIT ? ONE : -ONE;
    const steps = FEWEST_DIRECTIONS_ON + (dice >>> ONE_BIT) % DIRECTION_CHOICES;
    chase.direction = (chase.direction + turns * steps + GLINT_DIRECTIONS) % GLINT_DIRECTIONS;
    chase.shownTick = shownTick;
}

function hitsGlint(chase: GlintChase, {tick, isPressed, xFromHeap, yFromHeap, coreUnits}: GatherMoment, rules: GatherRules, ticks: GatherTicks): boolean {
    const {shownTick} = chase, spot = glintFromHeap(chase, coreUnits);
    if (!isPressed || Math.hypot(spot.x - xFromHeap, spot.y - yFromHeap) > rules.glintReachUnits) return false;
    return pressTimingAt(tick, {opensTick: shownTick, bestTick: shownTick + ticks.best, closesTick: shownTick + ticks.lingers, perfectWithinTicks: ticks.perfectWithin}) === PressTiming.Perfect;
}

function nearestEdge({xFromHeap, yFromHeap, coreUnits}: GatherMoment): FromHeap {
    const away = Math.max(ONE, Math.hypot(xFromHeap, yFromHeap));
    return {x: xFromHeap / away * coreUnits, y: yFromHeap / away * coreUnits};
}

export function stepRhythm(chase: GlintChase, moment: GatherMoment, rules: GatherRules, ticks: GatherTicks): RhythmStrike | undefined {
    const {tick, heap, isHeld} = moment;
    if (heap !== chase.heap) {
        chase.heap = heap;
        chase.streak = NO_STREAK;
        chase.strikes = NOTHING;
        if (heap !== NO_HEAP) moveGlint(chase, tick + ticks.appears);
    }
    if (heap === NO_HEAP) return undefined;
    if (tick > chase.shownTick + ticks.lingers) moveGlint(chase, tick + ticks.appears);
    if (!isHeld || tick < chase.readyTick) return undefined;
    const isPerfect = hitsGlint(chase, moment, rules, ticks), at = isPerfect ? glintFromHeap(chase, moment.coreUnits) : nearestEdge(moment);
    chase.streak = isPerfect ? chase.streak + ONE : NO_STREAK;
    chase.strikes++;
    chase.readyTick = tick + ticks.betweenStrikes;
    moveGlint(chase, tick + ticks.appears);
    return {result: isPerfect ? StrikeResult.Perfect : StrikeResult.Good, at};
}

export function stepGathering(chase: GlintChase, moment: GatherMoment, rules: GatherRules, ticks: GatherTicks, bonus: number): GatherStrike | undefined {
    const struck = stepRhythm(chase, moment, rules, ticks);
    if (struck === undefined) return undefined;
    const share = struck.result === StrikeResult.Perfect ? ONE + bonus : ONE, loosened = chase.loosened + Math.round(rules.loosensEachStrike * share);
    chase.loosened = loosened % rules.loosensPiece;
    return {...struck, scrap: Math.round(rules.scrapEachStrike * share), pieces: Math.floor(loosened / rules.loosensPiece), emptiesHeap: chase.strikes >= rules.strikesEachHeap};
}
