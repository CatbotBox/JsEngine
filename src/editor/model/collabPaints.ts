import {PIECE_TILES} from "../../engine/tileMaps/tilePiece";
import {TileMap} from "../../engine/tileMaps/tileMap";
import type {ReplacedRun, TileRun} from "../../engine/tileMaps/tilePainting";
import type {TileArea} from "../../engine/tileMaps/tileArea";
import type {SceneFieldValues} from "../../engine/scene/sceneDocument";
import type {CollabOperation, CollabPaintTiles, CollabRecordId} from "../project/collabProtocol";
import {MOST_RUNS_PER_STROKE, piecesOf} from "./tilePieces";
import {componentField} from "./writtenFields";

export const TILE_MAP_TYPE_NAME = "TileMap";
export const TILE_FIELDS = ["areas"] as const;
export const PAINTED_FIELDS: readonly string[] = TILE_FIELDS.map(key => componentField(TILE_MAP_TYPE_NAME, key));

const ONE_TILE = 1;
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

function clashes(remote: PathedOperation, own: OwnOperation): boolean {
    if (remote.path !== own.path) return false;
    const ownTargets = tileTargetsOf(own.op);
    if (!tileTargetsOf(remote.op).some(target => ownTargets.includes(target))) return false;
    if (remote.op.kind !== "paintTiles" || own.op.kind !== "paintTiles") return true;
    if (remote.op.runs.length * own.op.runs.length > MOST_COMPARED_PAIRS) return true;
    const ownRuns = runsByRow(own.op.runs);
    return remote.op.runs.some(run => ownRuns.get(run.row)?.some(other => isOverlapping(run, other)) === true);
}

export function areApart(remote: readonly PathedOperation[], own: readonly OwnOperation[]): boolean {
    return !remote.some(op => own.some(other => clashes(op, other)));
}

function savedMapOf({areas}: SceneFieldValues): TileMap | undefined {
    return Array.isArray(areas) ? Object.assign(new TileMap(), {areas: areas as unknown as TileArea[]}) : undefined;
}

function runsBetween(before: TileMap, after: TileMap): ReplacedRun[] {
    const runs: {column: number, row: number, length: number, letter: string, over: string}[] = [];
    const places = new Map([...before.pieces, ...after.pieces].map(({column, row}) => [`${column},${row}`, {column, row}]));
    for (const piece of places.values()) {
        for (let row = piece.row * PIECE_TILES; row < (piece.row + 1) * PIECE_TILES && runs.length <= MOST_RUNS_PER_STROKE; row++) {
            for (let column = piece.column * PIECE_TILES; column < (piece.column + 1) * PIECE_TILES; column++) {
                const letter = after.letterIn(column, row), over = before.letterIn(column, row), last = runs[runs.length - 1];
                if (letter === over) continue;
                if (last?.row === row && last.letter === letter && last.over === over && last.column + last.length === column) last.length++;
                else runs.push({column, row, length: ONE_TILE, letter, over});
            }
        }
    }
    return runs;
}

export function paintDiffsOf(target: CollabRecordId, previous: SceneFieldValues, current: SceneFieldValues): readonly PaintDiff[] | undefined {
    const before = savedMapOf(previous), after = savedMapOf(current), runs = before === undefined || after === undefined ? [] : runsBetween(before, after);
    if (before === undefined || after === undefined || runs.length > MOST_RUNS_PER_STROKE) return undefined;
    return piecesOf(runs).map(piece => ({
        op: {kind: "paintTiles", target, runs: piece.map(({over: _, ...run}) => run)},
        inverse: [{kind: "paintTiles", target, runs: piece.map(({over, ...run}) => ({...run, letter: over}))}],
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
    const cover = runsByRow(painted), part = (from: CollabPaintTiles, isCovered: boolean): CollabPaintTiles => ({...from, runs: cut(from.runs, cover, isCovered)});
    const backs = inverse.filter(back => back.kind === "paintTiles");
    return {
        known: {op: part(op, COVERED), inverse: backs.map(back => part(back, COVERED))},
        unknown: {op: part(op, LEFT_OVER), inverse: backs.map(back => part(back, LEFT_OVER))},
    };
}
