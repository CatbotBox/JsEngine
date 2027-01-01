import {EntityQuery} from "../../src/engine/core";
import {Key} from "../../src/engine/input";
import {Random} from "../../src/engine/math";
import {Velocity} from "../../src/engine/motion";
import {PathFollower} from "../../src/engine/pathfinding";
import {tileArea, TileMap} from "../../src/engine/tileMaps";
import {LocalPosition, LocalToWorld} from "../../src/engine/translation";
import {CaveGround, CaveRock, CaveWalker} from "../../demo/2d/scripts/components";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";

const COLUMNS = 160;
const ROWS = 100;
const SEED = 20261224;
const ROCK_FRACTION = 0.22;
const WALKERS = 500;
const RADIUS_UNITS = 1.2;
const SPEED_UNITS_PER_SECOND = 12;
const CENTER_UNITS = {x: 320, y: 200};
const DRIFT_UNITS_PER_FRAME = 0.2;
const FRAMES_PER_CHANGE = 10;
const SETTLE_FRAMES = 30;

async function startPaths(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "2d", backend}), {world} = game, random = new Random(SEED), walkers = new EntityQuery(world, [CaveWalker, LocalPosition]);
    await game.run(SETTLE_FRAMES);
    game.tap(Key.C);
    await game.runUntil(() => walkers.hasEntity(), "the cave");
    const mapOf = (marker: typeof CaveRock | typeof CaveGround): TileMap => new EntityQuery(world, [marker, TileMap]).getSingleton({map: TileMap}).map as TileMap;
    const rock = mapOf(CaveRock), columns = Array.from({length: COLUMNS}), rows = Array.from({length: ROWS}), {tileWidthUnits} = rock.tileSet!;
    mapOf(CaveGround).areas = [tileArea(rows.map(() => "_".repeat(COLUMNS)))];
    rock.areas = [tileArea(rows.map(() => columns.map(() => random.next() < ROCK_FRACTION ? "#" : ".").join("")))];
    const target = Object.assign(walkers.getSingleton({position: LocalPosition}).position as LocalPosition, CENTER_UNITS);
    for (let unit = 0; unit < WALKERS; unit++) {
        const follower = Object.assign(new PathFollower(), {radiusUnits: RADIUS_UNITS, speedUnitsPerSecond: SPEED_UNITS_PER_SECOND});
        world.entityManager.createEntity("unit", [new LocalPosition(random.next() * COLUMNS * tileWidthUnits, random.next() * ROWS * tileWidthUnits), new LocalToWorld(), new Velocity(), follower]);
    }
    const followers = new EntityQuery(world, [PathFollower]);
    return {
        game,
        beforeFrame: frame => {
            target.x += DRIFT_UNITS_PER_FRAME;
            followers.stream({write: {follower: PathFollower}}).consume(({follower}) => follower.goTo(target.x, target.y));
            if (frame % FRAMES_PER_CHANGE === 0) rock.setTile(rock.cellAt(target.x + random.next() * tileWidthUnits * FRAMES_PER_CHANGE, target.y), "crate");
        },
    };
}

export const PATH_SCENES: readonly BenchScene[] = [{name: "500 units on one field", backends: ALL_BACKENDS, start: startPaths}];
