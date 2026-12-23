import {MemoryPixelPresenter} from "../../src/backends/pixels/memoryPixelPresenter";
import {App} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {MS_PER_SECOND} from "../../src/engine/math/units";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {MARBLE_PROJECT, SHOPKEEPER_PROJECT, startCellsDemo, startPixelsDemo, SWARM_PROJECT, TANKS_PROJECT} from "../support/demoProjects";
import type {DemoProject} from "../support/demoProjects";
import {collectGarbage} from "../support/garbage";
import {expect, finishTest} from "../support/integrationReport";

const WORLDS = 5;
const MOST_THAT_A_COLLECTOR_MAY_STILL_SEE = 2;
const FRAMES = 60;
const FRAME_MS = MS_PER_SECOND / 60;
const TERMINAL_SIZE = {columns: 80, rows: 24};
const PIXEL_SIZE = {widthPx: 320, heightPx: 180};

type StartDemo = (world: World, project: DemoProject) => Promise<unknown>;

const onCells: StartDemo = (world, project) => startCellsDemo(world, new AnsiCellPresenter(new MemoryTerminal(TERMINAL_SIZE)), project);
const onPixels: StartDemo = (world, project) => startPixelsDemo(world, new MemoryPixelPresenter(PIXEL_SIZE), project);

const DEMOS: readonly {readonly name: string, readonly project: DemoProject, readonly start: StartDemo}[] = [
    {name: "Shopkeeper on cells", project: SHOPKEEPER_PROJECT, start: onCells},
    {name: "Swarm on pixels", project: SWARM_PROJECT, start: onPixels},
    {name: "Tanks on cells", project: TANKS_PROJECT, start: onCells},
    {name: "Marble on pixels", project: MARBLE_PROJECT, start: onPixels},
];

const {files, inflate} = nodePlatform();
const platform = new MemoryPlatform({fileSource: files, inflate});

async function playedAndStopped(project: DemoProject, start: StartDemo): Promise<WeakRef<World>> {
    const world = new App({platform}).createWorld();
    await start(world, project);
    for (let frame = 0; frame < FRAMES; frame++) {
        world.step(FRAME_MS);
        platform.advance(FRAME_MS);
    }
    world.stop();
    return new WeakRef(world);
}

async function main(): Promise<void> {
    for (const {name, project, start} of DEMOS) {
        const worlds: WeakRef<World>[] = [];
        for (let n = 0; n < WORLDS; n++) worlds.push(await playedAndStopped(project, start));
        await collectGarbage();
        const held = worlds.filter(world => world.deref() !== undefined).length;
        expect(held <= MOST_THAT_A_COLLECTOR_MAY_STILL_SEE, `nothing holds on to stopped worlds of ${name} (${held} of ${WORLDS} still in memory)`);
    }
    finishTest("stopped worlds");
}

void main();
