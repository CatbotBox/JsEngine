import {EMPTY_LETTER} from "../../engine/tileMaps/tileMap";
import {rectangleAround} from "../../engine/tileMaps/tileRectangle";
import type {ReplacedRun, TileRun} from "../../engine/tileMaps/tilePainting";
import type {TileRectangle} from "../../engine/tileMaps/tileRectangle";
import type {SceneFieldValues} from "../../engine/scene/sceneDocument";
import type {CollabOperation, CollabPaintTiles, CollabRecordId} from "../project/collabProtocol";
import {MOST_RUNS_PER_STROKE, piecesOf} from "./tilePieces";
import {componentField} from "./writtenFields";

export const TILE_MAP_TYPE_NAME = "TileMap";
export const TILE_FIELDS = ["rows", "firstColumn", "firstRow"] as const;
export const PAINTED_FIELDS: readonly string[] = TILE_FIELDS.map(key => componentField(TILE_MAP_TYPE_NAME, key));

const ONE_TILE = 1;
const FIRST_NUMBER = 0;
const MOST_COMPARED_PAIRS = 1_000_000;
const COVERED = true;
const LEFT_OVER = false;

interface PaintDiff {
    readonly op: CollabPaintTiles;
    readonly inverse: readonly [CollabPaintTiles];
}

interface PathedOperation {
    readonly path: string;
    readonly op: CollabOperation;
}

interface OwnOperation extends PathedOperation {
    readonly inverse: readonly PathedOperation[];
}

interface SavedTiles {
    readonly letters: readonly (readonly string[])[];
    readonly size: TileRectangle;
}

type RunsByRow = ReadonlyMap<number, readonly TileRun[]>;

function runsByRow(runs: readonly TileRun[]): RunsByRow {
    const byRow = new Map<number, TileRun[]>();
    for (const run of runs) {
        const inRow = byRow.get(run.row);
        if (inRow === undefined) byRow.set(run.row, [run]);
        else inRow.push(run);
    }
    return byRow;
}

function isOverlapping(a: TileRun, b: TileRun): boolean {
    return a.column < b.column + b.length && b.column < a.column + a.length;
}

export function isTileField(typeName: string, key: string): boolean {
    return PAINTED_FIELDS.includes(componentField(typeName, key));
}

function tileTargetsOf(op: CollabOperation): readonly CollabRecordId[] {
    if (op.kind === "paintTiles") return [op.target];
    return op.kind === "setFields" ? op.edits.flatMap(({target, typeName, key}) => isTileField(typeName, key) ? [target] : []) : [];
}

function changesSize({op, inverse}: OwnOperation): boolean {
    return [op, ...inverse.map(back => back.op)].some(painted => painted.kind === "paintTiles" && painted.size !== undefined);
}

function clashes(remote: PathedOperation, own: OwnOperation): boolean {
    if (remote.path !== own.path) return false;
    const ownTargets = tileTargetsOf(own.op);
    if (!tileTargetsOf(remote.op).some(target => ownTargets.includes(target))) return false;
    if (remote.op.kind !== "paintTiles" || own.op.kind !== "paintTiles") return true;
    if (remote.op.size !== undefined || changesSize(own)) return true;
    if (remote.op.runs.length * own.op.runs.length > MOST_COMPARED_PAIRS) return true;
    const ownRuns = runsByRow(own.op.runs);
    return remote.op.runs.some(run => ownRuns.get(run.row)?.some(other => isOverlapping(run, other)) === true);
}

export function areApart(remote: readonly PathedOperation[], own: readonly OwnOperation[]): boolean {
    return !remote.some(op => own.some(other => clashes(op, other)));
}

function savedTilesOf({rows, firstColumn, firstRow}: SceneFieldValues): SavedTiles | undefined {
    if (!Array.isArray(rows)) return undefined;
    const letters = rows.map(row => [...String(row)]), columns = letters.reduce((longest, row) => Math.max(longest, row.length), 0);
    const numberOf = (value: unknown): number => typeof value === "number" ? value : FIRST_NUMBER;
    return {letters, size: {firstColumn: numberOf(firstColumn), firstRow: numberOf(firstRow), columns, rows: letters.length}};
}

function letterIn({letters, size}: SavedTiles, column: number, row: number): string {
    return letters[row - size.firstRow]?.[column - size.firstColumn] ?? EMPTY_LETTER;
}

function runsBetween(before: SavedTiles, after: SavedTiles): ReplacedRun[] {
    const {firstColumn, firstRow, columns, rows} = rectangleAround(before.size, after.size), runs: {column: number, row: number, length: number, letter: string, over: string}[] = [];
    for (let row = firstRow; row < firstRow + rows && runs.length <= MOST_RUNS_PER_STROKE; row++) {
        for (let column = firstColumn; column < firstColumn + columns; column++) {
            const letter = letterIn(after, column, row), over = letterIn(before, column, row), last = runs[runs.length - 1];
            if (letter === over) continue;
            if (last?.row === row && last.letter === letter && last.over === over && last.column + last.length === column) last.length++;
            else runs.push({column, row, length: ONE_TILE, letter, over});
        }
    }
    return runs;
}

export function paintDiffsOf(target: CollabRecordId, previous: SceneFieldValues, current: SceneFieldValues): readonly PaintDiff[] | undefined {
    const before = savedTilesOf(previous), after = savedTilesOf(current), runs = before === undefined || after === undefined ? [] : runsBetween(before, after);
    if (before === undefined || after === undefined || runs.length > MOST_RUNS_PER_STROKE) return undefined;
    const pieces = piecesOf(runs);
    return pieces.map((piece, index) => ({
        op: {kind: "paintTiles", target, runs: piece.map(({over: _, ...run}) => run), ...index === pieces.length - 1 ? {size: after.size} : {}},
        inverse: [{kind: "paintTiles", target, runs: piece.map(({over, ...run}) => ({...run, letter: over})), ...index === 0 ? {size: before.size} : {}}],
    }));
}

function cut(runs: readonly TileRun[], cover: RunsByRow, isCovered: boolean): TileRun[] {
    return runs.flatMap(run => {
        const covering = cover.get(run.row)?.filter(other => isOverlapping(run, other)) ?? [], parts: {column: number, row: number, length: number, letter: string}[] = [];
        for (let column = run.column; column < run.column + run.length; column++) {
            if (covering.some(other => column >= other.column && column < other.column + other.length) !== isCovered) continue;
            const last = parts[parts.length - 1];
            if (last !== undefined && last.column + last.length === column) last.length++;
            else parts.push({column, row: run.row, length: ONE_TILE, letter: run.letter});
        }
        return parts;
    });
}

export interface SplitPaint {
    readonly known: {readonly op: CollabPaintTiles, readonly inverse: readonly CollabOperation[]};
    readonly unknown: {readonly op: CollabPaintTiles, readonly inverse: readonly CollabOperation[]};
}

export function splitPaint(op: CollabPaintTiles, inverse: readonly CollabOperation[], painted: readonly TileRun[]): SplitPaint {
    const cover = runsByRow(painted), {kind, target} = op;
    const withoutSize = (from: CollabPaintTiles): CollabPaintTiles => ({kind, target, runs: cut(from.runs, cover, COVERED)});
    const rest = (from: CollabPaintTiles): CollabPaintTiles => ({...from, runs: cut(from.runs, cover, LEFT_OVER)});
    const backs = inverse.filter(back => back.kind === "paintTiles");
    return {known: {op: withoutSize(op), inverse: backs.map(withoutSize)}, unknown: {op: rest(op), inverse: backs.map(rest)}};
}
