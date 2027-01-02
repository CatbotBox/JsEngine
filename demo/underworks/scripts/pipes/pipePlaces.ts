import type {EntityQuery} from "@jsengine/engine/core";
import {NEVER_TICK} from "./pipeComponents";
import type {PipeHand, PipePlace, PipeShape, PipeWork} from "./pipeComponents";

const WORKS_APART = 10_000;
const ROWS_APART = 100;
const FIRST = 1;

export type PipePlaceQuery = EntityQuery<(typeof PipePlace)[], []>;
export type PipeWorkQuery = EntityQuery<(typeof PipeWork)[], []>;

export interface LaidPipe {
    readonly shape: PipeShape;
    readonly turns: number;
    readonly changedTick: number;
}

export function placeNumberOf({work, column, row}: Readonly<Pick<PipePlace, "work" | "column" | "row">>): number {
    return (work + FIRST) * WORKS_APART + row * ROWS_APART + column + FIRST;
}

export function laidPipeAt(place: Readonly<PipePlace>, hand: Readonly<PipeHand> | undefined): LaidPipe {
    return hand !== undefined && hand.changedTick !== NEVER_TICK && hand.place === placeNumberOf(place) && hand.changedTick >= place.changedTick ? hand : place;
}
