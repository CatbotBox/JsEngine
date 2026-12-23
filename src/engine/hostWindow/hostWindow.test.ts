import {describe, expect, test} from "../testing/harness";
import {consoleMessagesDuring} from "../testing/consoleCapture";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import {Input} from "../input/input";
import {isInputEvent} from "../input/inputEventValidation";
import type {WindowStateEvent} from "../input/inputEvent";
import {HostWindow} from "./hostWindow";
import {readHostWindowCommand} from "./hostWindowCommandDecoding";
import type {HostWindowCommand} from "./hostWindowCommandDecoding";
import {HOST_WINDOW_CHANNEL_NAME} from "./hostWindowCommands";
import {HOST_WINDOW_SYSTEMS} from "./hostWindowSystems";
import {desktopFullscreenStateOfText} from "./desktopWindowRoutes";

const SWITCHABLE = true;
const FIXED = false;
const NEEDS_PLAYER_ACTION = true;
const FREELY = false;
const FULLSCREEN = true;
const WINDOWED = false;
const NO_PLAYER = null;
const UNKNOWN_OPCODE = 99;

interface WindowWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer | undefined;
    readonly hostWindow: HostWindow;
}

function windowWorld(playerOrNull: MemoryHostCommandPlayer | null = new MemoryHostCommandPlayer()): WindowWorld {
    const world = new World({platform: new MemoryPlatform()});
    const player = playerOrNull ?? undefined;
    world.resources.getOrCreate(HostCommands).player = player;
    createSystems(world, HOST_WINDOW_SYSTEMS);
    return {world, player, hostWindow: world.resources.get(HostWindow)};
}

function windowState(fullscreen: boolean, fullscreenSwitchable: boolean, fullscreenNeedsPlayerAction: boolean = FREELY): WindowStateEvent {
    return {type: "windowState", fullscreen, fullscreenSwitchable, fullscreenNeedsPlayerAction};
}

function report(world: World, fullscreen: boolean, fullscreenSwitchable: boolean = SWITCHABLE): void {
    world.resources.getOrCreate(Input).enqueue(windowState(fullscreen, fullscreenSwitchable));
}

function playedCommands(player: MemoryHostCommandPlayer): HostWindowCommand[] {
    const reader = new HostCommandReader();
    const commands: HostWindowCommand[] = [];
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) if (reader.channel === HOST_WINDOW_CHANNEL_NAME) commands.push(readHostWindowCommand(reader));
    }
    return commands;
}

describe("HostWindow", () => {
    test("without a host command player (the terminal) it asks nothing and every request is dropped", () => {
        const {world, hostWindow} = windowWorld(NO_PLAYER);
        const warnings = consoleMessagesDuring("warn", () => {
            world.step();
            hostWindow.requestFullscreen(FULLSCREEN);
            hostWindow.hidePointer(true);
            hostWindow.showTitle("Unseen");
            world.resources.get(HostCommands).playBack();
        });
        expect([hostWindow.reported, hostWindow.pointerHidden, warnings]).toEqual([false, false, []]);
    });

    test("a window command with an unknown opcode is refused", () => {
        const {world, player} = windowWorld(), commands = world.resources.get(HostCommands);
        commands.beginRecord(commands.channel(HOST_WINDOW_CHANNEL_NAME), UNKNOWN_OPCODE);
        commands.playBack();
        expect(() => playedCommands(player!)).toThrow(`${UNKNOWN_OPCODE} is not a window opcode`);
    });

    test("window state events are validated like every input event", () => {
        expect(isInputEvent(windowState(FULLSCREEN, SWITCHABLE))).toBe(true);
        for (const broken of [{fullscreen: 1}, {fullscreenSwitchable: undefined}, {fullscreenNeedsPlayerAction: undefined}]) expect(isInputEvent({...windowState(FULLSCREEN, SWITCHABLE), ...broken})).toBe(false);
    });

    test("the desktop fullscreen route reads only a {fullscreen: boolean} body", () => {
        expect(["{\"fullscreen\": true}", "{\"fullscreen\": \"yes\"}", "not json"].map(desktopFullscreenStateOfText)).toEqual([{fullscreen: true}, undefined, undefined]);
    });

    test("a reported state is kept; only a later different report counts as a fullscreen change, for one frame", () => {
        const {world, hostWindow} = windowWorld();
        report(world, FULLSCREEN);
        world.step();
        expect([hostWindow.reported, hostWindow.fullscreen, hostWindow.fullscreenSwitchable, hostWindow.fullscreenNeedsPlayerAction, hostWindow.fullscreenChanged]).toEqual([true, true, true, false, false]);
        world.resources.getOrCreate(Input).enqueue(windowState(WINDOWED, SWITCHABLE, NEEDS_PLAYER_ACTION));
        world.step();
        expect([hostWindow.fullscreen, hostWindow.fullscreenNeedsPlayerAction, hostWindow.fullscreenChanged]).toEqual([false, true, true]);
        world.step();
        expect(hostWindow.fullscreenChanged).toBe(false);
        report(world, WINDOWED);
        world.step();
        expect(hostWindow.fullscreenChanged).toBe(false);
    });

    test("fullscreen requests reach only a host that can switch; pointer hiding reaches any reported host, once per change", () => {
        const {world, player, hostWindow} = windowWorld();
        world.step();
        hostWindow.requestFullscreen(FULLSCREEN);
        hostWindow.hidePointer(true);
        report(world, WINDOWED, FIXED);
        world.step();
        hostWindow.requestFullscreen(FULLSCREEN);
        hostWindow.hidePointer(true);
        hostWindow.hidePointer(true);
        world.step();
        report(world, WINDOWED, SWITCHABLE);
        world.step();
        hostWindow.requestFullscreen(FULLSCREEN);
        hostWindow.hidePointer(false);
        world.step();
        expect(playedCommands(player!)).toEqual([
            {kind: "reportState"},
            {kind: "setPointerHidden", hidden: true},
            {kind: "setFullscreen", fullscreen: true},
            {kind: "setPointerHidden", hidden: false},
        ]);
    });

    test("a title set before the host reports waits for the report, and each new title is sent once", () => {
        const {world, player, hostWindow} = windowWorld();
        hostWindow.showTitle("Loading");
        hostWindow.showTitle("Höhle – Level 2");
        world.step();
        report(world, WINDOWED, FIXED);
        world.step();
        hostWindow.showTitle("Höhle – Level 2");
        hostWindow.showTitle("Höhle – Level 3");
        world.step();
        expect(hostWindow.title).toBe("Höhle – Level 3");
        expect(playedCommands(player!)).toEqual([{kind: "reportState"}, {kind: "setTitle", title: "Höhle – Level 2"}, {kind: "setTitle", title: "Höhle – Level 3"}]);
    });

    test("a report that does not follow the latest request counts as a refusal, for one frame", () => {
        const {world, hostWindow} = windowWorld();
        report(world, WINDOWED);
        world.step();
        expect(hostWindow.fullscreenRefused).toBe(false);
        hostWindow.requestFullscreen(FULLSCREEN);
        world.step();
        expect(hostWindow.fullscreenRefused).toBe(false);
        report(world, WINDOWED);
        world.step();
        expect([hostWindow.fullscreenRefused, hostWindow.fullscreenChanged]).toEqual([true, false]);
        report(world, WINDOWED);
        world.step();
        expect(hostWindow.fullscreenRefused).toBe(false);
        hostWindow.requestFullscreen(FULLSCREEN);
        report(world, FULLSCREEN);
        world.step();
        expect([hostWindow.fullscreenRefused, hostWindow.fullscreenChanged]).toEqual([false, true]);
    });
});
