import {App, EntityQuery} from "../../src/engine/core";
import type {ComponentCtor, World} from "../../src/engine/core";
import {Input, Key, NO_MODIFIERS} from "../../src/engine/input";
import {TileMap} from "../../src/engine/tileMaps";
import {LocalPosition} from "../../src/engine/translation";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {CaveFriend, CaveGround, CaveRock, CaveWalker} from "../../demo/2d/scripts/components";
import {pendingWorkSettled} from "../support/demoFrameHashScripts";
import {DEMO_2D_PROJECT, startCellsDemo} from "../support/demoProjects";
import {expect, expectNoErrorsLogged, finishTest, recordConsole} from "../support/integrationReport";

const FRAME_MS = 1000 / 60;
const SETTLE_FRAMES = 10;
const WALK_FRAMES = 90;
const DIG_FRAMES = 20;
const DIGS = 3;
const TILE_UNITS = 4;
const WALKER_RADIUS_UNITS = 1.4;
const NEAR_UNITS = 0.05;
const WALL_COLUMN = 13;
const CRATE_COLUMN = 21, CRATE_ROW = 10;
const GATHER_FRAMES = 660;
const COME_OUT_FRAMES = 120;
const FREE_FRIENDS = 3, FRIENDS = 5;
const BESIDE_UNITS = 8;

recordConsole();

function mapOn(world: World, marker: ComponentCtor<CaveRock>): TileMap {
    const query = new EntityQuery(world, [marker, TileMap]), map = query.getSingleton({map: TileMap}).map as TileMap;
    query.dispose();
    return map;
}

function walkerIn(world: World): LocalPosition | undefined {
    const query = new EntityQuery(world, [CaveWalker, LocalPosition]), position = query.tryGetSingleton({position: LocalPosition})?.position as LocalPosition | undefined;
    query.dispose();
    return position;
}

function friendsBeside(world: World, walker: LocalPosition): number {
    const query = new EntityQuery(world, [CaveFriend, LocalPosition]);
    let beside = 0;
    query.stream({read: {position: LocalPosition}}).forEach(({position}) => {
        if (Math.hypot(position.x - walker.x, position.y - walker.y) < BESIDE_UNITS) beside++;
    });
    query.dispose();
    return beside;
}

async function main(): Promise<void> {
    const world = new App({platform: new MemoryPlatform({fileSource: nodePlatform().files})}).createDebugWorld(), input = world.resources.getOrCreate(Input);
    await startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal({columns: 120, rows: 40})), DEMO_2D_PROJECT);
    const run = async (frames: number): Promise<void> => {
        for (let frame = 0; frame < frames; frame++) {
            world.step(FRAME_MS);
            await pendingWorkSettled();
        }
    };
    const press = (key: Key): void => input.enqueue({type: "keyDown", key, repeat: false, ...NO_MODIFIERS}), release = (key: Key): void => input.enqueue({type: "keyUp", key, ...NO_MODIFIERS});
    const walk = async (key: Key): Promise<void> => {
        press(key);
        await run(WALK_FRAMES);
        release(key);
        await run(1);
    };
    await run(SETTLE_FRAMES);
    press(Key.C);
    release(Key.C);
    await run(SETTLE_FRAMES);
    expect(walkerIn(world) !== undefined, "C opens the cave");
    await run(GATHER_FRAMES);
    expect(friendsBeside(world, walkerIn(world)!) === FREE_FRIENDS, `the friends who can walk through the cave come (${friendsBeside(world, walkerIn(world)!)} of ${FRIENDS})`);
    await walk(Key.Down);
    press(Key.E);
    release(Key.E);
    await run(1);
    await walk(Key.Up);
    await run(COME_OUT_FRAMES);
    expect(friendsBeside(world, walkerIn(world)!) === FRIENDS, `the friends behind the rock come once it is dug away (${friendsBeside(world, walkerIn(world)!)} of ${FRIENDS})`);
    await walk(Key.Right);
    expect(Math.abs(walkerIn(world)!.x - (WALL_COLUMN * TILE_UNITS - WALKER_RADIUS_UNITS)) < NEAR_UNITS, `the walker stops at the rock (${walkerIn(world)!.x})`);
    await walk(Key.Down);
    await walk(Key.Right);
    const rock = mapOn(world, CaveRock), ground = mapOn(world, CaveGround), crate = rock.cellIn(CRATE_COLUMN, CRATE_ROW), stoppedAt = walkerIn(world)!.x;
    expect(rock.tileAt(crate)?.name === "crate" && Math.abs(stoppedAt - (CRATE_COLUMN * TILE_UNITS - WALKER_RADIUS_UNITS)) < NEAR_UNITS, `a crate stops the walker (${stoppedAt})`);
    press(Key.Right);
    for (let dig = 0; dig < DIGS; dig++) {
        press(Key.E);
        release(Key.E);
        await run(DIG_FRAMES);
    }
    expect(rock.tileAt(crate) === undefined && ground.tileAt(crate)?.name === "rubble", "digging takes the crate away and leaves rubble");
    expect(walkerIn(world)!.x > (CRATE_COLUMN + 1) * TILE_UNITS, `the walker goes on where the crate was (${walkerIn(world)!.x})`);
    press(Key.C);
    release(Key.C);
    await run(SETTLE_FRAMES);
    expect(walkerIn(world) === undefined, "C goes back");
    expectNoErrorsLogged();
    finishTest("2D demo cave integration test");
}

void main();
