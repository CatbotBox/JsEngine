import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommandPlaybackGroup} from "../hostCommands/hostCommandPlaybackGroup";
import {HostCommands} from "../hostCommands/hostCommands";
import {GamepadButton} from "./gamepadButton";
import {GamepadInputSystem} from "./gamepadInputSystem";
import {GAMEPAD_SLOT_LIMIT} from "./inputEvent";
import {TouchControls, TouchControlsButton} from "./touchControls";
import {readTouchControlsCommand} from "./touchControlsCommandDecoding";
import type {TouchControlsCommand} from "./touchControlsCommandDecoding";
import {TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES, TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {TOUCH_CONTROL_SYSTEMS} from "./touchControlSystems";
import {TouchControlsSystem} from "./touchControlsSystem";
import {TouchControlsVisibility} from "./touchControlsVisibility";
import {HALF} from "../math/units";

const QUIET_FRAMES = 3;
const THREE_QUARTERS = 0.75;
const ACCENTED_LABEL = "Sauté ▶";
const LAST_SLOT_OFFSET = 1;
const OTHER_CHANNEL = "audio";
const UNKNOWN_OPCODE = 99;

interface TouchWorld {
    readonly world: World;
    readonly player: MemoryHostCommandPlayer;
}

function touchWorld(): TouchWorld {
    const world = new World({platform: new MemoryPlatform()}), player = new MemoryHostCommandPlayer();
    createSystems(world, TOUCH_CONTROL_SYSTEMS);
    world.resources.getOrCreate(HostCommands).player = player;
    return {world, player};
}

function buttonOf(button: GamepadButton, label: string): TouchControlsButton {
    const entry = new TouchControlsButton();
    entry.button = button;
    entry.label = label;
    return entry;
}

function decodedCommands(player: MemoryHostCommandPlayer): TouchControlsCommand[] {
    const commands: TouchControlsCommand[] = [];
    const reader = new HostCommandReader();
    for (const batch of player.batches) {
        reader.reset(batch);
        while (reader.next()) if (reader.channel === TOUCH_CONTROLS_CHANNEL_NAME) commands.push(readTouchControlsCommand(reader));
    }
    return commands;
}

function stepFrames(world: World, frames: number): void {
    for (let frame = 0; frame < frames; frame++) world.step();
}

describe("TouchControls", () => {
    test("the touch pad is the last gamepad slot, so browser pads keep their own slots", () => {
        expect(TOUCH_CONTROLS_PAD).toBe(GAMEPAD_SLOT_LIMIT - LAST_SLOT_OFFSET);
    });

    test("defaults: shown automatically, left stick only, no buttons, half opacity", () => {
        const controls = new TouchControls();
        expect([controls.visibility, controls.leftStick, controls.rightStick, controls.buttons, controls.opacity]).toEqual([TouchControlsVisibility.Auto, true, false, [], HALF]);
    });

    test("TOUCH_CONTROL_SYSTEMS brings the gamepad input system and host command playback beside its own system", () => {
        expect(TOUCH_CONTROL_SYSTEMS).toEqual([TouchControlsSystem, GamepadInputSystem, HostCommandPlaybackGroup]);
    });
});

describe("TouchControlsSystem", () => {
    test("without a TouchControls resource it sends nothing", () => {
        const {world, player} = touchWorld();
        stepFrames(world, QUIET_FRAMES);
        expect(player.batchCount).toBe(0);
    });

    test("sends the layout once when the resource appears, with labels decoded as text", () => {
        const {world, player} = touchWorld();
        world.step();
        const controls = world.resources.getOrCreate(TouchControls);
        controls.rightStick = true;
        controls.opacity = THREE_QUARTERS;
        controls.buttons = [buttonOf(GamepadButton.South, ACCENTED_LABEL), buttonOf(GamepadButton.Start, "")];
        stepFrames(world, QUIET_FRAMES);
        expect(decodedCommands(player)).toEqual([{
            kind: "showLayout",
            layout: {
                visibility: TouchControlsVisibility.Auto,
                leftStick: true,
                rightStick: true,
                opacity: THREE_QUARTERS,
                buttons: [{button: GamepadButton.South, label: ACCENTED_LABEL}, {button: GamepadButton.Start, label: ""}],
            },
        }]);
    });

    test("each change is sent again, including a button edited in place; an unchanged resource is not", () => {
        const {world, player} = touchWorld();
        const controls = world.resources.getOrCreate(TouchControls);
        controls.buttons = [buttonOf(GamepadButton.South, "A")];
        world.step();
        controls.visibility = TouchControlsVisibility.Always;
        world.step();
        controls.buttons[0].label = "B";
        world.step();
        controls.buttons[0].button = GamepadButton.East;
        stepFrames(world, QUIET_FRAMES);
        const layouts = decodedCommands(player).map(command => command.kind === "showLayout" ? [command.layout.visibility, command.layout.buttons] : command.kind);
        expect(layouts).toEqual([
            [TouchControlsVisibility.Auto, [{button: GamepadButton.South, label: "A"}]],
            [TouchControlsVisibility.Always, [{button: GamepadButton.South, label: "A"}]],
            [TouchControlsVisibility.Always, [{button: GamepadButton.South, label: "B"}]],
            [TouchControlsVisibility.Always, [{button: GamepadButton.East, label: "B"}]],
        ]);
    });

    test("removing the resource sends one remove, and adding it back sends the layout again", () => {
        const {world, player} = touchWorld();
        world.resources.getOrCreate(TouchControls);
        world.step();
        world.resources.remove(TouchControls);
        stepFrames(world, QUIET_FRAMES);
        world.resources.getOrCreate(TouchControls);
        world.step();
        expect(decodedCommands(player).map(command => command.kind)).toEqual(["showLayout", "remove", "showLayout"]);
    });

    test("with no host command player (the terminal) it records nothing, so no channel warning is printed", () => {
        const world = new World({platform: new MemoryPlatform()});
        createSystems(world, TOUCH_CONTROL_SYSTEMS);
        world.resources.getOrCreate(TouchControls);
        stepFrames(world, QUIET_FRAMES);
        const player = new MemoryHostCommandPlayer();
        world.resources.getOrCreate(HostCommands).player = player;
        world.step();
        expect(decodedCommands(player).map(command => command.kind)).toEqual(["showLayout"]);
    });
});

describe("readTouchControlsCommand", () => {
    function readerOf(channel: string, opcode: number): HostCommandReader {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        commands.player = player;
        commands.beginRecord(commands.channel(channel), opcode);
        commands.playBack();
        const reader = new HostCommandReader();
        reader.reset(player.batches[0]);
        reader.next();
        return reader;
    }

    test("reads a remove", () => {
        expect(readTouchControlsCommand(readerOf(TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES.remove))).toEqual({kind: "remove"});
    });

    test("rejects a record of another channel or an unknown opcode", () => {
        expect(() => readTouchControlsCommand(readerOf(OTHER_CHANNEL, TOUCH_CONTROLS_OPCODES.remove))).toThrow(OTHER_CHANNEL);
        expect(() => readTouchControlsCommand(readerOf(TOUCH_CONTROLS_CHANNEL_NAME, UNKNOWN_OPCODE))).toThrow(String(UNKNOWN_OPCODE));
    });
});
