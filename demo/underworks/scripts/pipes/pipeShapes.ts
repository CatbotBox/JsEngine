import {PipeShape} from "./pipeComponents";

export const PipeSide = {
    Up: 1,
    Right: 2,
    Down: 4,
    Left: 8,
} as const;

export type PipeSide = typeof PipeSide[keyof typeof PipeSide];

export const TURNS_AROUND = 4;
export const CHOOSABLE_SHAPES: readonly PipeShape[] = [PipeShape.Straight, PipeShape.Bend, PipeShape.Tee];

const {Up, Right, Down, Left} = PipeSide;
const EVERY_SIDE = Up | Right | Down | Left;
const NO_OPENINGS = 0;
const NEXT = 1;
const OPENINGS: Readonly<Record<PipeShape, number>> = {
    [PipeShape.None]: NO_OPENINGS,
    [PipeShape.End]: Up,
    [PipeShape.Straight]: Up | Down,
    [PipeShape.Bend]: Up | Right,
    [PipeShape.Tee]: Up | Right | Down,
};

export interface SideStep {
    readonly side: PipeSide;
    readonly opposite: PipeSide;
    readonly columns: number;
    readonly rows: number;
}

export const SIDE_STEPS: readonly SideStep[] = [
    {side: Up, opposite: Down, columns: 0, rows: -1}, {side: Right, opposite: Left, columns: 1, rows: 0}, {side: Down, opposite: Up, columns: 0, rows: 1}, {side: Left, opposite: Right, columns: -1, rows: 0},
];

export function openingsOf(shape: PipeShape, turns: number): number {
    const turned = OPENINGS[shape] << turns % TURNS_AROUND;
    return (turned | turned >> TURNS_AROUND) & EVERY_SIDE;
}

export function shapeAfter(shape: PipeShape): PipeShape {
    return CHOOSABLE_SHAPES[(CHOOSABLE_SHAPES.indexOf(shape) + NEXT) % CHOOSABLE_SHAPES.length];
}
