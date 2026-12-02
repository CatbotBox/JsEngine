import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {AUDIO_SYSTEMS} from "../audio/audioSystems";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import {System} from "../core/system";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HOST_COMMAND_SYSTEMS, HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {HostCommands} from "../hostCommands/hostCommands";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "./gamepadCommands";
import {readGamepadCommand} from "./gamepadCommandDecoding";
import {ANY_PAD, Gamepads} from "./gamepads";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS, GamepadSettings, MIN_GAMEPAD_POLL_INTERVAL_MS} from "./gamepadSettings";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {Input} from "./input";
import type {GamepadConnectedEvent} from "./inputEvent";
import {HALF} from "../math/units";

const PAD_1 = 1;
const PAD_2 = 2;
const PAD_ID = "scripted pad";
const STANDARD_MAPPING = true;
const NO_PADS: readonly number[] = [];
const NO_LAYOUTS_RESOURCE = undefined;
const RUMBLE_MS = 200;
const QUARTER = 0.25;
const ABOVE_FULL = 1.5;
const BELOW_ZERO = -0.2;
const NEGATIVE_MS = -50;
const STOP_MS = 0;
const FULL = 1;
const NONE = 0;
const SLOW_POLL_MS = 16;
const SLOWER_POLL_MS = 32;
const BELOW_MIN_POLL_MS = MIN_GAMEPAD_POLL_INTERVAL_MS - 1;
const QUIET_FRAMES = 3;

interface Rumble {
    readonly pad: number;
    readonly durationMs: number;
    readonly strongMagnitude: number;
    readonly weakMagnitude: number;
}

class RumbleRequests extends System {
    public readonly pending: Rumble[] = [];

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    public onUpdate(): void {
        const gamepads = this.world.resources.getOrCreate(Gamepads);
        for (const request of this.pending.splice(0)) gamepads.rumble(request.pad, request.durationMs, request.strongMagnitude, request.weakMagnitude);
    }
}

interface PadWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
    readonly requests: RumbleRequests;
}

function padConnected(pad: number): GamepadConnectedEvent {
    return {type: "gamepadConnected", pad, id: PAD_ID, standardMapping: STANDARD_MAPPING};
}

function padWorld(connectedPads: readonly number[] = NO_PADS): PadWorld {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
    createSystems(world, GAMEPAD_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    const input = world.resources.getOrCreate(Input);
    for (const pad of connectedPads) input.enqueue(padConnected(pad));
    return {world, player, requests: world.getOrCreateSystem(RumbleRequests)};
}

function rumbled(connectedPads: readonly number[], ...requests: Rumble[]): MemoryHostCommandPlayer {
    const {world, player, requests: system} = padWorld(connectedPads);
    system.pending.push(...requests);
    world.step();
    return player;
}

function rumbleFields(pad: number, durationMs: number, strongMagnitude: number, weakMagnitude: number): readonly number[] {
    return [pad, durationMs, strongMagnitude, weakMagnitude];
}

function pollIntervalsSent(player: MemoryHostCommandPlayer): number[] {
    return player.played.filter(command => command.channel === GAMEPAD_CHANNEL_NAME && command.opcode === GAMEPAD_OPCODES.setPollInterval).map(command => command.fields[0]);
}

describe("Gamepads.rumble", () => {
    test("records exactly one gamepad rumble command, played back in the same step, with the magnitudes clamped to 0..1", () => {
        const player = rumbled([PAD_1], {pad: PAD_1, durationMs: RUMBLE_MS, strongMagnitude: ABOVE_FULL, weakMagnitude: BELOW_ZERO});
        expect(player.batchCount).toBe(1);
        expect(player.played.map(command => [command.channel, command.opcode, command.fields])).toEqual([
            [GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES.rumble, rumbleFields(PAD_1, RUMBLE_MS, FULL, NONE)],
        ]);
    });

    test("ANY_PAD passes through, and magnitudes within range are kept", () => {
        expect(rumbled([PAD_1], {pad: ANY_PAD, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: QUARTER}).played.map(command => command.fields)).toEqual([
            rumbleFields(ANY_PAD, RUMBLE_MS, HALF, QUARTER),
        ]);
    });

    test("duration 0 means stop, and a negative or NaN duration counts as 0; a NaN magnitude counts as 0", () => {
        const player = rumbled(
            [PAD_1],
            {pad: PAD_1, durationMs: STOP_MS, strongMagnitude: HALF, weakMagnitude: HALF},
            {pad: PAD_1, durationMs: NEGATIVE_MS, strongMagnitude: HALF, weakMagnitude: HALF},
            {pad: PAD_1, durationMs: Number.NaN, strongMagnitude: Number.NaN, weakMagnitude: HALF},
        );
        expect(player.played.map(command => command.fields)).toEqual([
            rumbleFields(PAD_1, STOP_MS, HALF, HALF),
            rumbleFields(PAD_1, STOP_MS, HALF, HALF),
            rumbleFields(PAD_1, STOP_MS, NONE, HALF),
        ]);
    });

    test("decodes back into the rumble the game asked for", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer(), gamepads = new Gamepads();
        commands.player = player;
        gamepads.useHostCommands(commands);
        gamepads.beginFrame([padConnected(PAD_1)], new GamepadSettings(), NO_LAYOUTS_RESOURCE);
        gamepads.rumble(ANY_PAD, RUMBLE_MS, HALF, QUARTER);
        commands.playBack();
        const reader = new HostCommandReader();
        reader.reset(player.batches[0]);
        reader.next();
        expect(readGamepadCommand(reader)).toEqual({kind: "rumble", pad: ANY_PAD, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: QUARTER});
    });

    test("records nothing while no pad is connected, for a pad index or ANY_PAD", () => {
        const player = rumbled(NO_PADS,
            {pad: PAD_1, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: HALF},
            {pad: ANY_PAD, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: HALF},
        );
        expect(player.batchCount).toBe(0);
    });

    test("a connected pad's rumble is recorded, and an unconnected pad's beside it is not", () => {
        const player = rumbled([PAD_1],
            {pad: PAD_1, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: QUARTER},
            {pad: PAD_2, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: QUARTER},
        );
        expect(player.played.map(command => command.fields)).toEqual([rumbleFields(PAD_1, RUMBLE_MS, HALF, QUARTER)]);
    });

    test("ANY_PAD is recorded once with one pad connected", () => {
        const player = rumbled([PAD_2], {pad: ANY_PAD, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: QUARTER});
        expect(player.played.map(command => [command.channel, command.opcode, command.fields])).toEqual([
            [GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES.rumble, rumbleFields(ANY_PAD, RUMBLE_MS, HALF, QUARTER)],
        ]);
    });

    test("without GAMEPAD_SYSTEMS in the world it says how to add them", () => {
        expect(() => new Gamepads().rumble(ANY_PAD, RUMBLE_MS, HALF, HALF)).toThrow("GAMEPAD_SYSTEMS");
    });
});

describe("GamepadSettings.pollIntervalMs", () => {
    test("default settings, or none, record nothing", () => {
        const {world, player} = padWorld();
        for (let frame = 0; frame < QUIET_FRAMES; frame++) world.step();
        world.resources.getOrCreate(GamepadSettings);
        for (let frame = 0; frame < QUIET_FRAMES; frame++) world.step();
        expect(player.batchCount).toBe(0);
        expect(new GamepadSettings().pollIntervalMs).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
    });

    test("a non-default value is sent once, an unchanged one is not re-sent, and each change is sent again", () => {
        const {world, player} = padWorld();
        const settings = world.resources.getOrCreate(GamepadSettings);
        settings.pollIntervalMs = SLOW_POLL_MS;
        for (let frame = 0; frame < QUIET_FRAMES; frame++) world.step();
        expect(pollIntervalsSent(player)).toEqual([SLOW_POLL_MS]);
        settings.pollIntervalMs = SLOWER_POLL_MS;
        world.step();
        settings.pollIntervalMs = DEFAULT_GAMEPAD_POLL_INTERVAL_MS;
        world.step();
        world.step();
        expect(pollIntervalsSent(player)).toEqual([SLOW_POLL_MS, SLOWER_POLL_MS, DEFAULT_GAMEPAD_POLL_INTERVAL_MS]);
    });

    test("a value below the browser's timer floor counts as the default, so it sends nothing from the start", () => {
        const {world, player} = padWorld();
        world.resources.getOrCreate(GamepadSettings).pollIntervalMs = BELOW_MIN_POLL_MS;
        world.step();
        expect(player.batchCount).toBe(0);
    });
});

describe("GAMEPAD_SYSTEMS with AUDIO_SYSTEMS", () => {
    test("both lists bring the host command playback, and installing both creates one playback group", () => {
        expect(HOST_COMMAND_SYSTEMS.every(system => GAMEPAD_SYSTEMS.includes(system) && AUDIO_SYSTEMS.includes(system))).toBe(true);
        expect(HOST_COMMAND_SYSTEMS.includes(HostCommandPlaybackGroup)).toBe(true);
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...AUDIO_SYSTEMS, ...GAMEPAD_SYSTEMS]);
        expect([...world.systems()].filter(system => system instanceof HostCommandPlaybackGroup).length).toBe(1);
    });

    test("a world with both plays each step's commands back in one batch", () => {
        const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
        createSystems(world, [...AUDIO_SYSTEMS, ...GAMEPAD_SYSTEMS]);
        world.resources.getOrCreate(HostCommands).player = player;
        world.step();
        player.clear();
        world.resources.getOrCreate(GamepadSettings).pollIntervalMs = SLOW_POLL_MS;
        world.step();
        expect(player.batchCount).toBe(1);
        expect(pollIntervalsSent(player)).toEqual([SLOW_POLL_MS]);
    });
});
