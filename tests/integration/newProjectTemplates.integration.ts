import {rmSync} from "fs";
import {EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {LocalPosition, LocalRotation} from "../../src/engine/translation";
import {Sprite} from "../../src/engine/rendering/2d";
import {RenderMesh} from "../../src/engine/rendering/3d";
import {Camera} from "../../src/engine/rendering";
import {EXIT_SUCCESS} from "../../src/toolchain/cliArguments";
import {generateCommand} from "../../src/toolchain/commands/generate";
import {createProjectOutsideTheRepo, KEY_RELEASE_DELAY_MS, startProjectHeadless} from "../support/newProjects";
import type {RunningProject} from "../support/newProjects";

const ARROW_RIGHT = "\x1b[C";
const ARROW_DOWN = "\x1b[B";
const CTRL_C = "\x03";
const SETTLE_FRAMES = 4;
const HELD_FRAMES = 6;
const RELEASE_WAIT_MS = KEY_RELEASE_DELAY_MS * 5;
const NO_QUITS = 0;
const ONE_QUIT = 1;

function log(message: string): void {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string): void {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
consoleOverride.addConsoleEventListener(errorRecorder);

function countOf(world: World, type: typeof Camera | typeof Sprite | typeof RenderMesh): number {
    return new EntityQuery(world, [type]).entityCountIncludingDisabled();
}

function spritePosition(world: World): {readonly x: number, readonly y: number} {
    const row = new EntityQuery(world, [Sprite, LocalPosition]).tryGetSingleton({position: LocalPosition});
    return {x: row?.position.x ?? Number.NaN, y: row?.position.y ?? Number.NaN};
}

function cubeTurn(world: World): number {
    return new EntityQuery(world, [RenderMesh, LocalRotation]).tryGetSingleton({rotation: LocalRotation})?.rotation.y ?? Number.NaN;
}

function settle(running: RunningProject, frames: number = SETTLE_FRAMES): void {
    for (let frame = 0; frame < frames; frame++) running.tick();
}

async function stillAfterRelease(running: RunningProject): Promise<boolean> {
    await new Promise(resolveWait => setTimeout(resolveWait, RELEASE_WAIT_MS));
    settle(running);
    const before = spritePosition(running.world);
    settle(running);
    const after = spritePosition(running.world);
    return after.x === before.x && after.y === before.y;
}

function pressFor(running: RunningProject, key: string): void {
    for (let frame = 0; frame < HELD_FRAMES; frame++) {
        running.feed(key);
        running.tick();
    }
}

function expectQuitsOnCtrlC(running: RunningProject, label: string): void {
    expect(running.platform.quitCount === NO_QUITS, `${label}: still running before Ctrl+C`);
    running.feed(CTRL_C);
    running.tick();
    expect(running.platform.quitCount === ONE_QUIT, `${label}: Ctrl+C quits through the input map's quit action`);
}

async function checkEmpty(running: RunningProject): Promise<void> {
    settle(running);
    expect(running.started.startScene !== undefined && countOf(running.world, Camera) === 1, "empty: the start scene loads with its camera");
    expectQuitsOnCtrlC(running, "empty");
}

async function check2d(running: RunningProject): Promise<void> {
    settle(running);
    expect(countOf(running.world, Camera) === 1 && countOf(running.world, Sprite) === 1, "2d: the start scene loads with a camera and one sprite");
    expect(running.halfBlockCells() > 0, `2d: the sprite is drawn (${running.halfBlockCells()} half-block cells)`);
    const start = spritePosition(running.world);
    pressFor(running, ARROW_RIGHT);
    const right = spritePosition(running.world);
    expect(right.x > start.x && right.y === start.y, `2d: Right moves the sprite right (${start.x}, ${start.y} -> ${right.x}, ${right.y})`);
    expect(await stillAfterRelease(running), "2d: the sprite stops once Right is let go");
    const rested = spritePosition(running.world);
    pressFor(running, ARROW_DOWN);
    const down = spritePosition(running.world);
    expect(down.y > rested.y && down.x === rested.x, `2d: Down moves the sprite down (${rested.x}, ${rested.y} -> ${down.x}, ${down.y})`);
    expectQuitsOnCtrlC(running, "2d");
}

async function check3d(running: RunningProject): Promise<void> {
    settle(running);
    expect(countOf(running.world, Camera) === 1 && countOf(running.world, RenderMesh) === 1, "3d: the start scene loads with a camera and one mesh");
    expect(running.halfBlockCells() > 0, `3d: the cube is drawn (${running.halfBlockCells()} half-block cells)`);
    const before = cubeTurn(running.world);
    settle(running);
    const after = cubeTurn(running.world);
    expect(after !== before && !Number.isNaN(after), `3d: the starter script spins the cube (rotation y ${before} -> ${after})`);
    expectQuitsOnCtrlC(running, "3d");
}

const CHECKS = [
    {template: "empty", check: checkEmpty},
    {template: "2d", check: check2d},
    {template: "3d", check: check3d},
] as const;

async function main(): Promise<void> {
    for (const {template, check} of CHECKS) {
        const created = createProjectOutsideTheRepo(template, `New ${template} project`);
        try {
            expect(created.generateWarnings.length === 0, `${template}: generate warns about nothing${created.generateWarnings.length > 0 ? ": " + created.generateWarnings.join(" | ") : ""}`);
            expect(await generateCommand(["--check", "--project", created.folder]) === EXIT_SUCCESS, `${template}: generate --check passes`);
            await check(await startProjectHeadless(created.folder));
        } finally {
            rmSync(created.folder, {recursive: true, force: true});
        }
    }
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    consoleOverride.removeConsoleEventListener(errorRecorder);
    if (failures > 0) {
        console.error(`${failures} new project template failures`);
        process.exit(1);
    }
    log("new project templates OK");
}

void main();
