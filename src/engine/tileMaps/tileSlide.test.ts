import {Random} from "../math";
import {describe, expect, test} from "../testing/harness";
import {tileArea} from "./tileArea";
import {TileMap} from "./tileMap";
import {TileKind, TileSet} from "./tileSet";
import {PIECE_TILES} from "./tilePiece";
import {EVERY_TILE_KNOWN, TileSlide} from "./tileSlide";
import type {TileKnowledge} from "./tileSlide";

const RADIUS = 0.3;
const STEP = 0.1;
const DIGITS = 6;
const WALK_SEED = 7;
const WALK_LEGS = 1000;
const STEPS_PER_LEG = 20;
const FAR_STEP = 3;
const ROOM = ["########", "#......#", "#.##...#", "#.#..#.#", "#....#.#", "########"];

function mapOf(rows: string[], leftUnits = 0, topUnits = 0): TileMap {
    const rock = Object.assign(new TileKind(), {letter: "#", name: "rock", solid: true}), tileSet = Object.assign(new TileSet(), {tiles: [rock]});
    return Object.assign(new TileMap(), {tileSet, areas: [tileArea(rows)], leftUnits, topUnits});
}

function walked(map: TileMap, from: readonly [number, number], along: readonly [number, number], steps: number): readonly [number, number] {
    const slide = new TileSlide();
    let [x, y] = from;
    for (let step = 0; step < steps; step++) ({x, y} = slide.move(map, x, y, along[0], along[1], RADIUS));
    return [x, y];
}

describe("TileSlide", () => {
    test("open ground doesn't slow a walk, and a wall stops it at the circle's edge", () => {
        const map = mapOf(ROOM);
        expect(walked(map, [1.5, 1.5], [STEP, 0], 10)[0]).toBeCloseTo(2.5, DIGITS);
        expect(walked(map, [1.5, 1.5], [-STEP, 0], 10)[0]).toBeCloseTo(1 + RADIUS, DIGITS);
    });

    test("a slanted walk slides along a wall of many tiles at its full speed along the wall", () => {
        const map = mapOf(["##########", "..........", ".........."]), [x, y] = walked(map, [1, 1.5], [STEP, -STEP], 60);
        expect(x).toBeCloseTo(7, DIGITS);
        expect(y).toBeCloseTo(1 + RADIUS, DIGITS);
    });

    test("a walk against the edge of a corner goes round it", () => {
        const map = mapOf(["....", "..#.", "...."]), [x, y] = walked(map, [1, 0.8], [STEP, 0], 40);
        expect(x).toBeGreaterThan(3.5);
        expect(y).toBeCloseTo(1 - RADIUS, DIGITS);
    });

    test("one long step doesn't jump over a wall", () => {
        expect(walked(mapOf(["..#.."]), [0.5, 0.5], [FAR_STEP, 0], 1)[0]).toBeCloseTo(2 - RADIUS, DIGITS);
    });

    test("a long random walk never ends inside a wall and never gets stuck", () => {
        const map = mapOf(ROOM, -4, 9), slide = new TileSlide(), random = new Random(WALK_SEED), seen = new Set<number>();
        let x = -2.5, y = 10.5;
        for (let leg = 0; leg < WALK_LEGS; leg++) {
            const angle = random.between(0, 2 * Math.PI);
            for (let step = 0; step < STEPS_PER_LEG; step++) ({x, y} = slide.move(map, x, y, Math.cos(angle) * STEP, Math.sin(angle) * STEP, RADIUS));
            expect(slide.isFree(map, x, y, RADIUS)).toBe(true);
            seen.add(map.cellAt(x, y));
        }
        expect(seen.size).toBe(ROOM.join("").replaceAll("#", "").length);
    });

    test("a piece that isn't known stops a walk like a wall, until it is known", () => {
        const map = mapOf(["....................".repeat(2)]), slide = new TileSlide(), knowsFirst = {isKnown: (column: number, row: number) => column === 0 && row === 0};
        const walkedTo = (knowledge: TileKnowledge | undefined): number => slide.move(map, 15, 0.5, FAR_STEP, 0, RADIUS, knowledge).x;
        expect(walkedTo(knowsFirst)).toBeCloseTo(PIECE_TILES - RADIUS, DIGITS);
        expect(walkedTo(EVERY_TILE_KNOWN)).toBeCloseTo(15 + FAR_STEP, DIGITS);
    });

    test("who stands in a tile that became solid is let out at its open side", () => {
        const map = mapOf([".#.", "###"]), {x, y} = new TileSlide().move(map, 1.4, 0.5, 0, 0, RADIUS);
        expect(x).toBeCloseTo(1 - RADIUS, DIGITS);
        expect(y).toBeCloseTo(0.5, DIGITS);
    });
});
