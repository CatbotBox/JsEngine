import {App, EntityQuery} from "../../src/engine/core";
import type {World} from "../../src/engine/core";
import {LocalPosition} from "../../src/engine/translation";
import {MemoryPlatform, MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {Input} from "../../src/engine/input";
import {GAMEPAD_CHANNEL_NAME} from "../../src/engine/input/gamepadCommands";
import {Ansi, AnsiCellPresenter, nodePlatform} from "../../src/hosts/terminal";
import {TerminalInput} from "../../src/hosts/terminalInput";
import {consoleOverride} from "../../src/engine/debugging";
import {originalConsole} from "../../src/engine/debugging/originalConsole";
import {TerminalScreen} from "../support/terminalScreen";
import {DEMO_2D_PROJECT, startCellsDemo} from "../support/demoProjects";
import {Player} from "../../demo/2d/scripts/components";
import {Demo2dConfig} from "../../demo/2d/generated/config";

const FRAMES = 60;
const FRAME_MS = 1000 / 60;
const ARROW_UP = "\x1b[A";
const CTRL_C = "\x03";
const START = {columns: 120, rows: 40};
const RESIZED = {columns: 160, rows: 50};
const START_CHECK_FRAME = 4;
const SPACE_FRAME = 10;
const RESIZE_FRAME = 30;
const ARROW_EVERY_FRAMES = 4;
const MIN_CROSS_CELLS = 10;
const PIXELS_PER_SPACE = 1000;
const PROMPT_ROWS = 1;
const FIRST_ARROW_FRAME = 0;

function log(message: string) {
    process.stdout.write(message + "\n");
}

let failures = 0;
function expect(condition: boolean, label: string) {
    if (condition) log(`ok   ${label}`);
    else {
        failures++;
        log(`FAIL ${label}`);
    }
}

interface PlayerPosition {
    readonly x: number;
    readonly y: number;
}

function playerPositionOrUndefined(world: World): PlayerPosition | undefined {
    const row = new EntityQuery(world, [Player, LocalPosition]).tryGetSingleton({position: LocalPosition});
    return row === undefined ? undefined : {x: row.position.x, y: row.position.y};
}

const errors: string[] = [];
const errorRecorder: Console = Object.create(originalConsole);
errorRecorder.error = (...data: unknown[]) => errors.push(data.map(String).join(" "));
const GAMEPAD_CHANNEL_WARNING = `"${GAMEPAD_CHANNEL_NAME}" host commands`;
const gamepadChannelWarnings: string[] = [];
errorRecorder.warn = (...data: unknown[]) => {
    const text = data.map(String).join(" ");
    if (text.includes(GAMEPAD_CHANNEL_WARNING)) gamepadChannelWarnings.push(text);
};
consoleOverride.addConsoleEventListener(errorRecorder);

async function main(): Promise<void> {
    const platform = new MemoryPlatform({fileSource: nodePlatform().files});
    const gameTerminal = new MemoryTerminal(START);
    const terminal = new TerminalScreen(START.columns, START.rows);
    const world = new App({platform}).createDebugWorld();
    const presenter = new AnsiCellPresenter(gameTerminal);
    const terminalInput = new TerminalInput({
        terminal: gameTerminal,
        platform,
        sink: world.resources.getOrCreate(Input),
        mouse: true,
    }).start();
    await startCellsDemo(world, presenter, DEMO_2D_PROJECT);

    const tick = () => {
        const before = gameTerminal.length;
        world.step(FRAME_MS);
        terminal.write(gameTerminal.text().slice(before));
    };

    function expectFramePainted(size: {columns: number, rows: number}, when: string) {
        const cells = size.columns * (size.rows - PROMPT_ROWS);
        const written = terminal.writtenCells(size.columns, size.rows - PROMPT_ROWS);
        expect(written === cells, `every frame cell painted ${when} (${written}/${cells})`);
    }

    expect(gameTerminal.started && gameTerminal.text().includes("\x1b[?1003h"), "the launch wiring started terminal input with the mouse on");

    let start: PlayerPosition | undefined;
    let arrowPresses = 0;
    let framesWritten = 0;
    let entitiesBeforeSpace = 0;
    for (let frame = 0; frame < FRAMES; frame++) {
        if (frame === SPACE_FRAME) {
            entitiesBeforeSpace = world.enabledEntityCount;
            gameTerminal.feed(" ");
        }
        start ??= playerPositionOrUndefined(world);
        if (frame % ARROW_EVERY_FRAMES === FIRST_ARROW_FRAME) {
            gameTerminal.feed(ARROW_UP);
            if (start !== undefined) arrowPresses++;
        }
        if (frame === RESIZE_FRAME) {
            gameTerminal.resize(RESIZED.columns, RESIZED.rows);
            terminal.resize(RESIZED.columns, RESIZED.rows);
        }
        const before = gameTerminal.length;
        tick();
        if (gameTerminal.length > before) framesWritten++;
        if (frame === START_CHECK_FRAME) {
            expectFramePainted(START, "on start");
            const crossCells = terminal.count("▀");
            expect(crossCells >= MIN_CROSS_CELLS, `the crosses are visible on start (${crossCells} half-block cells)`);
        }
        if (frame === RESIZE_FRAME) expectFramePainted(RESIZED, "after a resize");
    }

    const screen = Ansi.strip(gameTerminal.text());
    expect(framesWritten > FRAMES / 2, `frames written (${framesWritten}/${FRAMES})`);
    expect(screen.includes("FPS:"), "the FPS label rendered");
    expect(screen.includes("Fading pixels:"), "the fading-pixel counter rendered");
    const end = playerPositionOrUndefined(world);
    const climbed = arrowPresses * world.resources.get(Demo2dConfig).playerStepYUnits;
    expect(start !== undefined && end !== undefined && arrowPresses > 0 && end.x === start.x && end.y === start.y - climbed,
        `each Up press moved the player one step up (${start?.x}, ${start?.y} -> ${end?.x}, ${end?.y} after ${arrowPresses} presses)`);
    expect(world.enabledEntityCount === entitiesBeforeSpace + PIXELS_PER_SPACE, `Space spawned ${PIXELS_PER_SPACE} pixels (${entitiesBeforeSpace} -> ${world.enabledEntityCount})`);
    expect(errors.length === 0, `no errors logged${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);

    gameTerminal.feed(CTRL_C);
    expect(platform.quitCount === 0, "Ctrl+C waits for the next frame's input");
    tick();
    expect(platform.quitCount === 1, "Ctrl+C stopped the world and quit the platform");
    expect(errors.length === 0, `no errors logged while quitting${errors.length > 0 ? ": " + errors.join(" | ") : ""}`);
    expect(gamepadChannelWarnings.length === 0, `no gamepad host command warning logged${gamepadChannelWarnings.length > 0 ? ": " + gamepadChannelWarnings.join(" | ") : ""}`);
    const altScreenExits = gameTerminal.text().split(Ansi.modes.altScreenExit).length - 1;
    expect(altScreenExits === 1, `stopping the world restored the presenter's screen once (${altScreenExits})`);

    terminalInput.stop();
    expect(!gameTerminal.started && gameTerminal.text().endsWith("\x1b[?1003l\x1b[?1006l\x1b[?1016l"), "stopping terminal input restored the terminal");
    consoleOverride.removeConsoleEventListener(errorRecorder);

    if (failures > 0) {
        console.error(`${failures} demo smoke-test failures`);
        process.exit(1);
    }
    log("2D demo smoke test OK");
}

void main();
