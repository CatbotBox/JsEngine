import {EmptiedHeaps, NO_HEAP} from "./jobComponents";

const PLACES = [{heap: "firstHeap", until: "firstUntilTick"}, {heap: "secondHeap", until: "secondUntilTick"}, {heap: "thirdHeap", until: "thirdUntilTick"}, {heap: "fourthHeap", until: "fourthUntilTick"}] as const;

export function isEmptied(emptied: Readonly<EmptiedHeaps>, heap: number, tick: number): boolean {
    return heap !== NO_HEAP && PLACES.some(place => emptied[place.heap] === heap && tick < emptied[place.until]);
}

export function rememberEmptied(emptied: EmptiedHeaps, heap: number, untilTick: number): void {
    const place = PLACES.reduce((soonest, each) => emptied[each.until] < emptied[soonest.until] ? each : soonest);
    emptied[place.heap] = heap;
    emptied[place.until] = untilTick;
}
