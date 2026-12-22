import {describe, expect, test} from "../testing/harness";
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
import {HOST_WINDOW_CHANNEL_NAME, HOST_WINDOW_OPCODES} from "./hostWindowCommands";
import {HOST_WINDOW_SYSTEMS} from "./hostWindowSystems";
import {desktopFullscreenStateOfText, desktopFullscreenStateText} from "./desktopWindowRoutes";

const SWITCHABLE = true;
const FIXED = false;
const NEEDS_PLAYER_ACTION = true;
const FREELY = false;
const FULLSCREEN = true;
const WINDOWED = false;
const UNKNOWN_OPCODE = 99;
const NO_PLAYER = null;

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
    test("the first frame asks a host that plays commands for its window state, once", () => {
        const {world, player} = windowWorld();
        world.step();
        world.step();
        expect(playedCommands(player!)).toEqual([{kind: "reportState"}]);
    });

    test("without a host command player (the terminal) it asks nothing and every request is dropped", () => {
        const {world, hostWindow} = windowWorld(NO_PLAYER);
        world.step();
        hostWindow.requestFullscreen(FULLSCREEN);
        hostWindow.hidePointer(true);
        world.step();
        expect(hostWindow.reported).toBe(false);
        expect(hostWindow.pointerHidden).toBe(false);
        expect(world.resources.get(HostCommands).player).toBeUndefined();
    });

    test("a reported state is kept; only a later different report counts as a fullscreen change, for one frame", () => {
        const {world, hostWindow} = windowWorld();
        report(world, FULLSCREEN);
        world.step();
        expect([hostWindow.reported, hostWindow.fullscreen, hostWindow.fullscreenSwitchable, hostWindow.fullscreenChanged]).toEqual([true, true, true, false]);
        report(world, WINDOWED);
        world.step();
        expect([hostWindow.fullscreen, hostWindow.fullscreenChanged]).toEqual([false, true]);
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

    test("the host says whether fullscreen needs a player action", () => {
        const {world, hostWindow} = windowWorld();
        report(world, WINDOWED);
        world.step();
        expect(hostWindow.fullscreenNeedsPlayerAction).toBe(false);
        world.resources.getOrCreate(Input).enqueue(windowState(WINDOWED, SWITCHABLE, NEEDS_PLAYER_ACTION));
        world.step();
        expect(hostWindow.fullscreenNeedsPlayerAction).toBe(true);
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

    test("window state events are validated like every input event, and other opcodes are rejected by the decoder", () => {
        expect(isInputEvent(windowState(FULLSCREEN, SWITCHABLE))).toBe(true);
        expect(isInputEvent({type: "windowState", fullscreen: 1, fullscreenSwitchable: true, fullscreenNeedsPlayerAction: false})).toBe(false);
        expect(isInputEvent({type: "windowState", fullscreen: true, fullscreenNeedsPlayerAction: false})).toBe(false);
        expect(isInputEvent({type: "windowState", fullscreen: true, fullscreenSwitchable: true})).toBe(false);
        const commands = new HostCommands();
        const player = new MemoryHostCommandPlayer();
        commands.player = player;
        commands.beginRecord(commands.channel(HOST_WINDOW_CHANNEL_NAME), UNKNOWN_OPCODE);
        commands.playBack();
        const reader = new HostCommandReader();
        reader.reset(player.batches[0]);
        reader.next();
        expect(() => readHostWindowCommand(reader)).toThrow(`${UNKNOWN_OPCODE} is not a window opcode`);
        expect(HOST_WINDOW_OPCODES.reportState).not.toBe(UNKNOWN_OPCODE);
    });

    test("the desktop fullscreen route reads only a {fullscreen: boolean} body", () => {
        expect(desktopFullscreenStateOfText(desktopFullscreenStateText(true))).toEqual({fullscreen: true});
        expect(desktopFullscreenStateOfText("{\"fullscreen\": \"yes\"}")).toBeUndefined();
        expect(desktopFullscreenStateOfText("not json")).toBeUndefined();
    });
});
