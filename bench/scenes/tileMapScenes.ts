import {EntityQuery} from "../../src/engine/core";
import {Random} from "../../src/engine/math";
import {Key} from "../../src/engine/input";
import {tileArea, TileMap} from "../../src/engine/tileMaps";
import {LocalPosition} from "../../src/engine/translation";
import {CaveGround, CaveRock, CaveWalker} from "../../demo/2d/scripts/components";
import {ALL_BACKENDS} from "./benchOutput";
import type {BenchBackend} from "./benchOutput";
import {openDemo} from "./benchScene";
import type {BenchRun, BenchScene} from "./benchScene";

const SIDE_TILES = 400;
const SEED = 20261224;
const ROCK_FRACTION = 0.3;
const START_UNITS = 200;
const DRIFT_UNITS_PER_FRAME = 0.7;
const FRAMES_PER_CHANGE = 10;
const SETTLE_FRAMES = 30;

async function startTileMap(backend: BenchBackend): Promise<BenchRun> {
    const game = await openDemo({demo: "2d", backend}), {world} = game, random = new Random(SEED), walkers = new EntityQuery(world, [CaveWalker, LocalPosition]);
    await game.run(SETTLE_FRAMES);
    game.tap(Key.C);
    await game.runUntil(() => walkers.hasEntity(), "the cave");
    const mapOf = (marker: typeof CaveRock | typeof CaveGround): TileMap => new EntityQuery(world, [marker, TileMap]).getSingleton({map: TileMap}).map as TileMap;
    const rock = mapOf(CaveRock), columns = Array.from({length: SIDE_TILES});
    mapOf(CaveGround).areas = [tileArea(columns.map(() => "_".repeat(SIDE_TILES)))];
    rock.areas = [tileArea(columns.map(() => columns.map(() => random.next() < ROCK_FRACTION ? "#" : ".").join("")))];
    const position = walkers.getSingleton({position: LocalPosition}).position as LocalPosition;
    position.x = position.y = START_UNITS;
    return {
        game,
        beforeFrame: frame => {
            position.x += DRIFT_UNITS_PER_FRAME;
            position.y += DRIFT_UNITS_PER_FRAME;
            if (frame % FRAMES_PER_CHANGE === 0) rock.setTile(rock.cellAt(position.x, position.y), "crate");
        },
    };
}

export const TILE_MAP_SCENES: readonly BenchScene[] = [{name: "tile map of 160,000", backends: ALL_BACKENDS, start: startTileMap}];
