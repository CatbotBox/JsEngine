import {glintFromHeap} from "../glintChase";
import type {HeapPlace} from "../heapPlaces";
import type {GlintChase} from "../jobComponents";

export const BotCare = {
    HoldsTheButton: "HoldsTheButton",
    HitsTheGlint: "HitsTheGlint",
} as const;

export type BotCare = typeof BotCare[keyof typeof BotCare];

export interface BotView {
    readonly tick: number;
    readonly x: number;
    readonly y: number;
    readonly hasPick: boolean;
    readonly pegX: number;
    readonly pegY: number;
    readonly bodyRadiusUnits: number;
    readonly bestTicks: number;
    readonly heaps: readonly HeapPlace[];
    readonly obstacles: readonly HeapPlace[];
    readonly chase: Readonly<Pick<GlintChase, "heap" | "direction" | "shownTick">>;
}

export interface BotPush {
    readonly x: number;
    readonly y: number;
    readonly uses: boolean;
}

const STANDS: BotPush = {x: 0, y: 0, uses: false};
const AT_PEG_UNITS = 2;
const AT_GLINT_UNITS = 1;
const AT_HEAP_UNITS = 1.5;
const FURTHEST_STEP_RAD = 0.5;
const EVERY_SECOND_TICK = 2;
const KEEPS_AWAY_UNITS = 1;

function pushTowards({x, y}: BotView, toX: number, toY: number, closeUnits: number): BotPush {
    const distance = Math.hypot(toX - x, toY - y);
    return distance <= closeUnits ? STANDS : {x: (toX - x) / distance, y: (toY - y) / distance, uses: false};
}

function pastObstacles(view: BotView, push: BotPush): BotPush {
    const blocking = view.obstacles.find(({x, y, coreUnits}) => Math.hypot(x - view.x, y - view.y) < coreUnits + view.bodyRadiusUnits + KEEPS_AWAY_UNITS && (x - view.x) * push.x + (y - view.y) * push.y > 0);
    if (blocking === undefined) return push;
    const awayX = view.x - blocking.x, awayY = view.y - blocking.y, distance = Math.hypot(awayX, awayY), side = awayX * push.y - awayY * push.x >= 0 ? 1 : -1;
    return {...push, x: -awayY / distance * side, y: awayX / distance * side};
}

function pushAround(view: BotView, heap: HeapPlace, toX: number, toY: number): BotPush {
    const radius = heap.coreUnits + view.bodyRadiusUnits, now = Math.atan2(view.y - heap.y, view.x - heap.x), goal = Math.atan2(toY, toX);
    const turn = Math.atan2(Math.sin(goal - now), Math.cos(goal - now)), next = now + Math.max(-FURTHEST_STEP_RAD, Math.min(FURTHEST_STEP_RAD, turn));
    return pushTowards(view, heap.x + Math.cos(next) * radius, heap.y + Math.sin(next) * radius, AT_GLINT_UNITS);
}

export function gathererPush(view: BotView, care: BotCare): BotPush {
    if (!view.hasPick) {
        const way = pushTowards(view, view.pegX, view.pegY, AT_PEG_UNITS);
        return way === STANDS ? {...STANDS, uses: view.tick % EVERY_SECOND_TICK === 0} : pastObstacles(view, way);
    }
    const heap = view.heaps.find(({number}) => number === view.chase.heap);
    if (heap === undefined) {
        const distanceTo = (place: HeapPlace): number => Math.hypot(place.x - view.x, place.y - view.y), nearest = [...view.heaps].sort((a, b) => distanceTo(a) - distanceTo(b))[0];
        return nearest === undefined ? STANDS : pastObstacles(view, pushTowards(view, nearest.x, nearest.y, nearest.coreUnits + view.bodyRadiusUnits + AT_HEAP_UNITS));
    }
    if (care === BotCare.HoldsTheButton) return {...STANDS, uses: true};
    const glint = glintFromHeap(view.chase, heap.coreUnits);
    return {...pushAround(view, heap, glint.x, glint.y), uses: view.tick - view.chase.shownTick === view.bestTicks};
}
