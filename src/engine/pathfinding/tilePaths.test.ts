import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {World} from "../core/world";
import {MotionSystem} from "../motion/motionSystem";
import {Velocity} from "../motion/velocity";
import {Color} from "../rendering/color";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {Dice} from "../testing/dice";
import {tileRows} from "../testing/tileRows";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {runTicks, TICKS_PER_SECOND} from "../testing/physicsTestRig";
import {TileMap} from "../tileMaps/tileMap";
import {tileArea} from "../tileMaps/tileArea";
import type {TileArea} from "../tileMaps/tileArea";
import {TileMapSystem} from "../tileMaps/tileMapSystem";
import {TileKind, TileSet} from "../tileMaps/tileSet";
import {LocalPosition, LocalToWorld} from "../translation";
import {PathFollower} from "./pathFollower";
import {PATH_FOLLOW_SYSTEMS} from "./pathFollowSystem";
import {PathGrid} from "./pathGrid";
import {PathTiles} from "./pathTiles";
import {TILE_PATH_SYSTEMS} from "./tilePathSystem";
import type {Waypoint} from "./waypoint";

const SMALL_RADIUS = 0.3;
const MUD_COST = 4;
const PLENTY_OF_CELLS = 1_000_000;
const MOST_STEPS = 2000;
const PLACES_AFTER_FIVE_SECONDS = 720171.486648798;

interface Level {
    readonly world: World;
    readonly map: TileMap;
    readonly grid: PathGrid;
}

function tileSetOf(): TileSet {
    const rock = Object.assign(new TileKind(), {letter: "#", name: "rock", solid: true}), mud = Object.assign(new TileKind(), {letter: "m", name: "mud", walkCost: MUD_COST});
    return Object.assign(new TileSet(), {tiles: [rock, mud]});
}

function pathWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, [TileMapSystem, ...TILE_PATH_SYSTEMS, ...PATH_FOLLOW_SYSTEMS, MotionSystem]);
    return world;
}

function enclosed(rows: string[]): TileArea {
    const wall = "#".repeat(rows[0].length + 2);
    return tileArea([wall, ...rows.map(row => `#${row}#`), wall], -1, -1);
}

function levelOf(rows: string[] | TileArea, settings: Partial<PathGrid> = {}): Level {
    const world = pathWorld();
    const entity = world.entityManager.createEntity("map", [Object.assign(new TileMap(), {tileSet: tileSetOf(), areas: [Array.isArray(rows) ? tileArea(rows) : rows]}), new PathTiles(), Object.assign(new PathGrid(), settings), new LocalPosition(), new LocalToWorld()]);
    runTicks(world, 1);
    return {world, map: world.entityManager.getComponent<TileMap>(entity, TileMap)!, grid: world.entityManager.getComponent<PathGrid>(entity, PathGrid)!};
}

function walked(grid: PathGrid, x: number, y: number, targetX: number, targetY: number, radius = SMALL_RADIUS): Waypoint[] | undefined {
    const way: Waypoint[] = [], at = {x, y};
    while (at.x !== targetX || at.y !== targetY) {
        if (!grid.waypointToward(at.x, at.y, targetX, targetY, radius, at) || way.length > MOST_STEPS) return undefined;
        way.push({x: at.x, y: at.y});
    }
    return way;
}

function follower(world: World, x: number, y: number, radiusUnits = SMALL_RADIUS): Entity {
    return world.entityManager.createEntity("unit", [new LocalPosition(x, y), new LocalToWorld(), new Velocity(), Object.assign(new PathFollower(), {radiusUnits, speedUnitsPerSecond: 6})]);
}

function placeOf(world: World, entity: Entity): readonly [number, number] {
    const {x, y} = world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!;
    return [x, y];
}

function followerOf(world: World, entity: Entity): PathFollower {
    return world.entityManager.getComponent<PathFollower>(entity, PathFollower)!;
}

function randomRows(dice: Dice, columns: number, rows: number): string[] {
    return Array.from({length: rows}, () => Array.from({length: columns}, () => dice.pick(["#", "#", "m", ".", ".", ".", "."])).join(""));
}

describe("paths over tiles", () => {
    test("a unit walks straight where the line is clear and round a rock where it is not", () => {
        const {grid} = levelOf([
            ".......",
            "...#...",
            "...#...",
            ".......",
        ]);
        expect(walked(grid, 0.5, 0.5, 6.25, 0.75)).toEqual([{x: 6.25, y: 0.75}]);
        const round = walked(grid, 1.5, 1.5, 5.5, 1.5)!;
        expect([round.length > 1, round.every(({y}) => y === 0.5 || y === 1.5)]).toEqual([true, true]);
    });

    test("no unit slips between two rocks that touch at a corner", () => {
        const {grid} = levelOf(enclosed([
            "..#",
            ".#.",
            "#..",
        ]));
        expect(walked(grid, 0.5, 0.5, 2.5, 2.5)).toBeUndefined();
    });

    test("a wide unit takes the wide opening, a small one the near one", () => {
        const {grid} = levelOf(enclosed([
            "...#.....",
            "...#.....",
            ".........",
            "...#.....",
            "...#.....",
            "...#.....",
            ".........",
            ".........",
            ".........",
        ]));
        const deepest = (radius: number): number => Math.max(...walked(grid, 1.5, 2.5, 6.5, 2.5, radius)!.map(({y}) => y));
        expect([deepest(SMALL_RADIUS), deepest(1.2) > 6]).toEqual([2.5, true]);
    });

    test("a unit passes an opening it just fits, wherever the cells of the grid lie", () => {
        const {grid} = levelOf(enclosed([
            "...#...",
            ".......",
            "...#...",
        ]), {cellUnits: 0.5});
        expect([walked(grid, 1.25, 2.25, 5.75, 0.75, 0.49) !== undefined, walked(grid, 1.25, 1.75, 5.75, 1.25, 0.6)]).toEqual([true, undefined]);
    });

    test("mud is walked round while the way round costs less", () => {
        const rows = [".......", "..mmm..", ".......", "#######"], {grid} = levelOf(rows);
        expect(walked(grid, 0.5, 1.5, 6.5, 1.5)!.some(({y}) => y !== 1.5)).toBe(true);
        const {grid: narrow} = levelOf(["#########", "#..mmm..#", "#########"]);
        expect(walked(narrow, 1.5, 1.5, 7.5, 1.5)!.every(({y}) => y === 1.5)).toBe(true);
    });

    test("a grid whose tiles changed in play answers like one built from the changed tiles", () => {
        const dice = new Dice(5), columns = 24, rows = 18, {world, map, grid} = levelOf(randomRows(dice, columns, rows), {cellsPerStep: PLENTY_OF_CELLS}), spot = (count: number): number => dice.below(count) + 0.5;
        for (let round = 0; round < 60; round++) {
            const targetX = spot(columns), targetY = spot(rows), asks = Array.from({length: 6}, () => [spot(columns), spot(rows), dice.pick([SMALL_RADIUS, 0.9])] as const);
            for (const [x, y, radius] of asks) walked(grid, x, y, targetX, targetY, radius);
            map.change(Array.from({length: 3}, () => ({cell: map.cellIn(dice.below(columns), dice.below(rows)), tile: dice.pick([undefined, "rock", "mud"])})));
            runTicks(world, 1);
            const {grid: fresh} = levelOf(tileRows(map, columns, rows), {cellsPerStep: PLENTY_OF_CELLS});
            for (const [x, y, radius] of asks) expect(walked(grid, x, y, targetX, targetY, radius)).toEqual(walked(fresh, x, y, targetX, targetY, radius));
        }
    });

    test("a grid follows its map when only the size of the tiles changes", () => {
        const {world, map, grid} = levelOf(["....", ".#..", "...."]), image = SpriteImage.solid(1, 1, Color.BLACK);
        expect(walked(grid, 0.5, 0.5, 40.5, 0.5)).toBeUndefined();
        Object.assign(map.tileSet!, {image, tileWidthPx: 2, tileHeightPx: 2});
        runTicks(world, 1);
        expect(walked(grid, 0.5, 0.5, 40.5, 0.5)).toEqual([{x: 40.5, y: 0.5}]);
        expect(walked(grid, 1, 3, 5, 3)!.length > 1).toBe(true);
    });

    test("a small budget spreads a field over steps and gives the same way", () => {
        const rows = randomRows(new Dice(8), 40, 40).map((row, index) => index === 20 ? ".".repeat(39) + "#" : row), quick = levelOf(rows), slow = levelOf(rows, {cellsPerStep: 50}), into = {x: 0, y: 0};
        const whole = walked(quick.grid, 0.5, 20.5, 38.5, 1.5) ?? walked(quick.grid, 0.5, 20.5, 38.5, 20.5);
        expect(whole).toBeDefined();
        const {x: targetX, y: targetY} = whole![whole!.length - 1];
        let steps = 0;
        while (!slow.grid.waypointToward(0.5, 20.5, targetX, targetY, 0.45, into) && steps < MOST_STEPS) {
            runTicks(slow.world, 1);
            steps++;
        }
        expect(steps < MOST_STEPS).toBe(true);
        expect(walked(slow.grid, 0.5, 20.5, targetX, targetY, 0.45)).toEqual(walked(quick.grid, 0.5, 20.5, targetX, targetY, 0.45));
    });
});

describe("PathFollower", () => {
    const ROOMS = [
        "..........",
        ".########.",
        ".#......#.",
        ".#......#.",
        ".########.",
        "..........",
    ];

    test("walks round the rocks without touching them, lands on its target and stops", () => {
        const {world, map} = levelOf(ROOMS), unit = follower(world, 0.5, 2.5), touched: string[] = [];
        followerOf(world, unit).goTo(9.4, 3.25);
        for (let k = 0; k < 6 * TICKS_PER_SECOND; k++) {
            runTicks(world, 1);
            const [x, y] = placeOf(world, unit);
            for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (map.tileAt(map.cellAt(x + dx * SMALL_RADIUS * 0.9, y + dy * SMALL_RADIUS * 0.9))?.solid === true) touched.push(`${x} ${y}`);
        }
        const [x, y] = placeOf(world, unit);
        expect([touched, Math.abs(x - 9.4) < 0.02, Math.abs(y - 3.25) < 0.02, followerOf(world, unit).isWalking]).toEqual([[], true, true, false]);
    });

    test("a target too near a rock for its size is reached as near as it fits", () => {
        const {world} = levelOf(ROOMS), unit = follower(world, 9.5, 0.5);
        followerOf(world, unit).goTo(9.05, 3.25);
        runTicks(world, 3 * TICKS_PER_SECOND);
        const [x, y] = placeOf(world, unit);
        expect([Math.abs(x - 9.5) < 0.02, Math.abs(y - 3.5) < 0.02, followerOf(world, unit).isWalking]).toEqual([true, true, false]);
    });

    test("stands where no way leads and sets off when one is dug", () => {
        const {world, map} = levelOf(ROOMS), unit = follower(world, 3.5, 2.5);
        followerOf(world, unit).goTo(9.5, 2.5);
        runTicks(world, TICKS_PER_SECOND);
        expect(placeOf(world, unit)).toEqual([3.5, 2.5]);
        map.setTile(map.cellIn(8, 3), undefined);
        runTicks(world, 3 * TICKS_PER_SECOND);
        expect(followerOf(world, unit).isWalking).toBe(false);
        expect(Math.abs(placeOf(world, unit)[0] - 9.5) < 0.02).toBe(true);
    });

    test("every unit that has a way arrives, however tight, and none walks into a rock", () => {
        for (const [cellUnits, radius, rock] of [[1, 0.49, 0.25], [0.5, 0.49, 0.25], [0.5, 0.95, 0.09]]) {
            const dice = new Dice(1), side = 30, rows = Array.from({length: side}, () => Array.from({length: side}, () => dice.chance(rock) ? "#" : ".").join(""));
            const {world, map} = levelOf(rows, {cellUnits}), isRockAt = (x: number, y: number): boolean => map.tileAt(map.cellAt(x, y))?.solid === true;
            const touches = (x: number, y: number, reach: number): boolean => [-reach, 0, reach].some(dx => [-reach, 0, reach].some(dy => isRockAt(x + dx, y + dy)));
            const middles = Array.from({length: 200}, () => [dice.below(side - 2) + 1.5, dice.below(side - 2) + 1.5]).filter(([x, y]) => !touches(x, y, radius));
            const units = middles.slice(0, 20).map(([x, y]) => follower(world, x, y, radius)), targets = middles.slice(20, 40);
            units.forEach((unit, k) => followerOf(world, unit).goTo(targets[k][0], targets[k][1]));
            for (let k = 0; k < 20 * TICKS_PER_SECOND; k++) {
                runTicks(world, 1);
                for (const unit of units) expect(touches(...placeOf(world, unit), radius - 0.05)).toBe(false);
            }
            units.forEach((unit, k) => {
                const {hasWaypoint, isWalking} = followerOf(world, unit), [x, y] = placeOf(world, unit);
                if (hasWaypoint) expect([isWalking, Math.hypot(x - targets[k][0], y - targets[k][1]) < 0.05]).toEqual([false, true]);
            });
            expect(units.filter(unit => followerOf(world, unit).hasWaypoint).length > 10).toBe(true);
        }
    });

    test("waits where it is while the scene has no map to read, and goes once it has one", () => {
        const rows = ["....", ".##.", "...."], arrivals: Readonly<Record<string, (world: World, map: TileMap | undefined) => void>> = {
            "no map": world => void world.entityManager.createEntity("late map", [Object.assign(new TileMap(), {tileSet: tileSetOf(), areas: [tileArea(rows)]}), new LocalPosition(), new LocalToWorld()]),
            "a map without its tile set": (_, map) => void Object.assign(map!, {tileSet: tileSetOf()}),
            "an empty map": (_, map) => void Object.assign(map!, {areas: [tileArea(rows)]}),
        };
        const starts: Readonly<Record<string, TileMap | undefined>> = {"no map": undefined, "a map without its tile set": Object.assign(new TileMap(), {areas: [tileArea(rows)]}), "an empty map": Object.assign(new TileMap(), {tileSet: tileSetOf()})};
        for (const [name, arrive] of Object.entries(arrivals)) {
            const world = pathWorld(), start = starts[name], places = [new LocalPosition(), new LocalToWorld()];
            const entity = world.entityManager.createEntity("grid", [new PathTiles(), new PathGrid(), ...places, ...(start === undefined ? [] : [start])]), unit = follower(world, 0.5, 1.5);
            followerOf(world, unit).goTo(3.5, 1.5);
            runTicks(world, 30);
            expect([name, placeOf(world, unit)]).toEqual([name, [0.5, 1.5]]);
            arrive(world, world.entityManager.getComponent<TileMap>(entity, TileMap));
            runTicks(world, 2 * TICKS_PER_SECOND);
            expect([name, Math.abs(placeOf(world, unit)[0] - 3.5) < 0.02, followerOf(world, unit).isWalking]).toEqual([name, true, false]);
        }
    });

    test("units on one field end up in the same places whatever runs them", () => {
        const dice = new Dice(3), {world, map} = levelOf(randomRows(dice, 48, 48), {cellsPerStep: 500}), units = Array.from({length: 120}, () => follower(world, dice.below(480) / 10, dice.below(480) / 10, dice.pick([0.3, 0.45])));
        units.forEach((unit, k) => followerOf(world, unit).goTo(k % 3 === 0 ? 20.25 : 30.5, 24.75));
        for (let round = 0; round < 20; round++) {
            map.setTile(map.cellIn(dice.below(48), dice.below(48)), dice.pick([undefined, "rock"]));
            runTicks(world, 15);
        }
        expect(units.flatMap(unit => placeOf(world, unit)).reduce((sum, value, k) => sum + value * (k + 1), 0)).toBe(PLACES_AFTER_FIVE_SECONDS);
    });

    test("a map that begins left of and above its entity is walked around where it is drawn, and growing it to the left moves no wall", () => {
        const rows = [".....", ".###.", "....."], {world, map, grid} = levelOf(rows), moved = levelOf(rows);
        const direct = walked(grid, 0.5, 1.5, 4.5, 1.5)!;
        moved.map.areas = [tileArea(rows, -10, -20)];
        runTicks(moved.world, 1);
        const shifted = walked(moved.grid, -9.5, -18.5, -5.5, -18.5)!;
        expect(shifted.length).toBe(direct.length);
        shifted.forEach(({x, y}, step) => {
            expect(x + 10).toBeCloseTo(direct[step].x, 5);
            expect(y + 20).toBeCloseTo(direct[step].y, 5);
        });
        map.setTile(map.cellIn(-9, 1), "rock");
        runTicks(world, 1);
        expect(walked(grid, 0.5, 1.5, 4.5, 1.5)).toEqual(direct);
    });

    test("tiles too far apart for a grid of this size find no way, and do again when the far one is gone", () => {
        const {world, map, grid} = levelOf([".....", ".###.", "....."]), before = walked(grid, 0.5, 1.5, 4.5, 1.5);
        map.setTile(map.cellIn(90_000, 90_000), "rock");
        runTicks(world, 3);
        expect(walked(grid, 0.5, 1.5, 4.5, 1.5)).toBeUndefined();
        map.setTile(map.cellIn(90_000, 90_000), undefined);
        runTicks(world, 1);
        expect(walked(grid, 0.5, 1.5, 4.5, 1.5)).toEqual(before);
    });
});
