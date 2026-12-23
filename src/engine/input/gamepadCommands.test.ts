import {describe, expect, test} from "../testing/harness";
import {padConnected} from "../testing/inputEvents";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {AUDIO_SYSTEMS} from "../audio/audioSystems";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {createSystems} from "../core/createSystems";
import {System} from "../core/system";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {HostCommands} from "../hostCommands/hostCommands";
import {GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES} from "./gamepadCommands";
import {readGamepadCommand} from "./gamepadCommandDecoding";
import {rumbleEveryPad} from "./gamepadRumble";
import {ANY_PAD, Gamepads} from "./gamepads";
import {DEFAULT_GAMEPAD_POLL_INTERVAL_MS, GamepadSettings, MIN_GAMEPAD_POLL_INTERVAL_MS} from "./gamepadSettings";
import {GAMEPAD_SYSTEMS} from "./gamepadSystems";
import {Input} from "./input";
import {HALF} from "../math/units";

const PAD_1 = 1;
const PAD_2 = 2;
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

function pollIntervalsSent(player: MemoryHostCommandPlayer): number[] {
    return player.played.filter(command => command.channel === GAMEPAD_CHANNEL_NAME && command.opcode === GAMEPAD_OPCODES.setPollInterval).map(command => command.fields[0]);
}

describe("Gamepads.rumble", () => {
    test("records a rumble of a connected pad or ANY_PAD, clamping magnitudes to 0..1 and counting negative and NaN values as 0", () => {
        const rumble = (pad: number, durationMs: number, strongMagnitude: number, weakMagnitude: number): Rumble => ({pad, durationMs, strongMagnitude, weakMagnitude});
        const cases: readonly (readonly [Rumble, readonly number[]])[] = [
            [rumble(PAD_1, RUMBLE_MS, ABOVE_FULL, BELOW_ZERO), [PAD_1, RUMBLE_MS, FULL, NONE]],
            [rumble(ANY_PAD, RUMBLE_MS, HALF, QUARTER), [ANY_PAD, RUMBLE_MS, HALF, QUARTER]],
            [rumble(PAD_1, STOP_MS, HALF, HALF), [PAD_1, STOP_MS, HALF, HALF]],
            [rumble(PAD_1, NEGATIVE_MS, HALF, HALF), [PAD_1, STOP_MS, HALF, HALF]],
            [rumble(PAD_1, Number.NaN, Number.NaN, HALF), [PAD_1, STOP_MS, NONE, HALF]],
        ];
        const player = rumbled([PAD_1], ...cases.map(([request]) => request), rumble(PAD_2, RUMBLE_MS, HALF, HALF));
        expect(player.batchCount).toBe(1);
        expect(player.played.map(command => [command.channel, command.opcode, command.fields])).toEqual(cases.map(([, fields]) => [GAMEPAD_CHANNEL_NAME, GAMEPAD_OPCODES.rumble, fields]));
        expect(rumbled(NO_PADS, rumble(PAD_1, RUMBLE_MS, HALF, HALF), rumble(ANY_PAD, RUMBLE_MS, HALF, HALF)).batchCount).toBe(0);
    });

    test("rumbling every pad at half strength decodes back into half the magnitudes", () => {
        const world = new World({platform: new MemoryPlatform()}), commands = new HostCommands(), player = new MemoryHostCommandPlayer(), gamepads = world.resources.insert(new Gamepads());
        commands.player = player;
        gamepads.useHostCommands(commands);
        gamepads.beginFrame([padConnected(PAD_1)], new GamepadSettings(), NO_LAYOUTS_RESOURCE);
        rumbleEveryPad(world, {durationMs: RUMBLE_MS, strongMagnitude: FULL, weakMagnitude: HALF}, HALF);
        commands.playBack();
        const reader = new HostCommandReader();
        reader.reset(player.batches[0]);
        reader.next();
        expect(readGamepadCommand(reader)).toEqual({kind: "rumble", pad: ANY_PAD, durationMs: RUMBLE_MS, strongMagnitude: HALF, weakMagnitude: QUARTER});
    });

    test("without GAMEPAD_SYSTEMS in the world it says how to add them", () => {
        expect(() => new Gamepads().rumble(ANY_PAD, RUMBLE_MS, HALF, HALF)).toThrow("GAMEPAD_SYSTEMS");
    });
});

describe("GamepadSettings.pollIntervalMs", () => {
    test("default settings, none, or a value below the browser's timer floor record nothing", () => {
        const {world, player} = padWorld();
        for (let frame = 0; frame < QUIET_FRAMES; frame++) world.step();
        const settings = world.resources.getOrCreate(GamepadSettings);
        expect(settings.pollIntervalMs).toBe(DEFAULT_GAMEPAD_POLL_INTERVAL_MS);
        for (let frame = 0; frame < QUIET_FRAMES; frame++) world.step();
        settings.pollIntervalMs = BELOW_MIN_POLL_MS;
        world.step();
        expect(player.batchCount).toBe(0);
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
});

describe("GAMEPAD_SYSTEMS with AUDIO_SYSTEMS", () => {
    test("a world with both plays each step's commands back in one batch", () => {
        const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
        createSystems(world, [...AUDIO_SYSTEMS, ...GAMEPAD_SYSTEMS]);
        expect([...world.systems()].filter(system => system instanceof HostCommandPlaybackGroup).length).toBe(1);
        world.resources.getOrCreate(HostCommands).player = player;
        world.step();
        player.clear();
        world.resources.getOrCreate(GamepadSettings).pollIntervalMs = SLOW_POLL_MS;
        world.step();
        expect(player.batchCount).toBe(1);
        expect(pollIntervalsSent(player)).toEqual([SLOW_POLL_MS]);
    });
});
