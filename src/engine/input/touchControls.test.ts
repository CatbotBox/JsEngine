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
import {GAMEPAD_SLOT_LIMIT, NO_MODIFIERS} from "./inputEvent";
import type {InputEvent} from "./inputEvent";
import {Input} from "./input";
import {Key} from "./key";
import {TouchControls, TouchControlsButton} from "./touchControls";
import {readTouchControlsCommand} from "./touchControlsCommandDecoding";
import type {TouchControlsCommand} from "./touchControlsCommandDecoding";
import {SHOW_LAYOUT_FIELDS, TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES, TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {TOUCH_CONTROL_SYSTEMS} from "./touchControlSystems";
import {TouchControlsSystem} from "./touchControlsSystem";
import {TouchControlsOrientation} from "./touchControlsOrientation";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "./touchControlsPlacement";
import {TouchControlsVisibility} from "./touchControlsVisibility";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroStick} from "./touchControlsGyro";
import type {TouchControlsGyroLayout} from "./touchControlsCommandDecoding";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {dataAssetDocumentText, newDataAssetDocument} from "../scene/dataAssetDocument";
import {dataAssetsOf} from "../scene/dataAssets";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {HALF} from "../math/units";

const MOVE_LABEL = "MOVE";
const QUIET_FRAMES = 3;
const THREE_QUARTERS = 0.75;
const ACCENTED_LABEL = "Sauté ▶";
const LAST_SLOT_OFFSET = 1;
const OTHER_CHANNEL = "audio";
const UNKNOWN_OPCODE = 99;
const STEEP_FULL_TILT_DEGREES = 15;
const WIDE_DEADZONE_DEGREES = 6;
const TOUCH_CONTROLS_PATH = "assets/touchControls.asset.json";
const RESERVED_CSS_PX = 120;
const UNKNOWN_PLACEMENT = 7;
const FIRST_ENUM_MEMBER = 0;
const NO_BUTTONS = 0;
const NOT_REPEATED = false;
const STANDARD_MAPPING = true;
const TOUCH_PAD_CONNECTED: InputEvent = {type: "gamepadConnected", pad: TOUCH_CONTROLS_PAD, id: "Touch controls", standardMapping: STANDARD_MAPPING};
const KEY_DOWN: InputEvent = {type: "keyDown", key: Key.Z, repeat: NOT_REPEATED, ...NO_MODIFIERS};
const DEFAULT_GYRO: TouchControlsGyroLayout = {
    stick: TouchGyroStick.None,
    fullTiltDegrees: DEFAULT_GYRO_FULL_TILT_DEGREES,
    deadzoneDegrees: DEFAULT_GYRO_DEADZONE_DEGREES,
    xDirection: TouchGyroDirection.Normal,
    yDirection: TouchGyroDirection.Normal,
};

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

function stepWith(world: World, ...events: InputEvent[]): void {
    const input = world.resources.getOrCreate(Input);
    for (const event of events) input.enqueue(event);
    world.step();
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
        controls.leftStickLabel = MOVE_LABEL;
        controls.opacity = THREE_QUARTERS;
        controls.buttons = [buttonOf(GamepadButton.South, ACCENTED_LABEL), buttonOf(GamepadButton.Start, "")];
        stepFrames(world, QUIET_FRAMES);
        expect(decodedCommands(player)).toEqual([{
            kind: "showLayout",
            layout: {
                visibility: TouchControlsVisibility.Auto,
                leftStick: true,
                rightStick: true,
                leftStickLabel: MOVE_LABEL,
                rightStickLabel: "",
                opacity: THREE_QUARTERS,
                gyro: DEFAULT_GYRO,
                placement: TouchControlsPlacement.Overlay,
                reservedCssPx: FIT_RESERVED_TO_CONTROLS,
                orientation: TouchControlsOrientation.Any,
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

    test("renaming a stick sends the layout again", () => {
        const {world, player} = touchWorld();
        const controls = world.resources.getOrCreate(TouchControls);
        world.step();
        controls.rightStickLabel = MOVE_LABEL;
        stepFrames(world, QUIET_FRAMES);
        const labels = decodedCommands(player).map(command => command.kind === "showLayout" ? command.layout.rightStickLabel : command.kind);
        expect(labels).toEqual(["", MOVE_LABEL]);
    });

    test("gyro settings round-trip through the layout command, and changing one sends the layout again", () => {
        const {world, player} = touchWorld();
        const controls = world.resources.getOrCreate(TouchControls);
        controls.gyroStick = TouchGyroStick.Right;
        controls.gyroFullTiltDegrees = STEEP_FULL_TILT_DEGREES;
        controls.gyroDeadzoneDegrees = WIDE_DEADZONE_DEGREES;
        controls.gyroXDirection = TouchGyroDirection.Inverted;
        world.step();
        controls.gyroYDirection = TouchGyroDirection.Inverted;
        stepFrames(world, QUIET_FRAMES);
        const gyros = decodedCommands(player).map(command => command.kind === "showLayout" ? command.layout.gyro : undefined);
        const sent: TouchControlsGyroLayout = {
            stick: TouchGyroStick.Right,
            fullTiltDegrees: STEEP_FULL_TILT_DEGREES,
            deadzoneDegrees: WIDE_DEADZONE_DEGREES,
            xDirection: TouchGyroDirection.Inverted,
            yDirection: TouchGyroDirection.Normal,
        };
        expect(gyros).toEqual([sent, {...sent, yDirection: TouchGyroDirection.Inverted}]);
    });

    test("placement and reserved size round-trip through the layout command, and changing one sends the layout again", () => {
        const {world, player} = touchWorld();
        const controls = world.resources.getOrCreate(TouchControls);
        controls.placement = TouchControlsPlacement.Beside;
        world.step();
        controls.reservedCssPx = RESERVED_CSS_PX;
        stepFrames(world, QUIET_FRAMES);
        const placements = decodedCommands(player).map(command => command.kind === "showLayout" ? [command.layout.placement, command.layout.reservedCssPx] : undefined);
        expect(placements).toEqual([[TouchControlsPlacement.Beside, FIT_RESERVED_TO_CONTROLS], [TouchControlsPlacement.Beside, RESERVED_CSS_PX]]);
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

    test("Auto: a key after the touch pad connects sends one switch from touch, after the layout", () => {
        const {world, player} = touchWorld();
        world.resources.getOrCreate(TouchControls);
        world.step();
        stepWith(world, TOUCH_PAD_CONNECTED);
        stepWith(world, KEY_DOWN);
        stepWith(world, KEY_DOWN);
        stepFrames(world, QUIET_FRAMES);
        expect(decodedCommands(player).map(command => command.kind)).toEqual(["showLayout", "switchedFromTouch"]);
    });

    test("Always and Never never send a switch from touch", () => {
        for (const visibility of [TouchControlsVisibility.Always, TouchControlsVisibility.Never]) {
            const {world, player} = touchWorld();
            world.resources.getOrCreate(TouchControls).visibility = visibility;
            world.step();
            stepWith(world, TOUCH_PAD_CONNECTED);
            stepWith(world, KEY_DOWN);
            expect(decodedCommands(player).map(command => command.kind)).toEqual(["showLayout"]);
        }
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

describe("TouchControls data asset", () => {
    test("an asset saved before the gyro fields existed loads in strict mode with tilt off and the default tilt shape", () => {
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        const fields = {visibility: "Always", leftStick: true, rightStick: true, buttons: [{button: "South", label: "A"}], opacity: THREE_QUARTERS};
        const world = new World({platform: new MemoryPlatform({files: {[TOUCH_CONTROLS_PATH]: dataAssetDocumentText(newDataAssetDocument("TouchControls", fields))}})});
        const assets = dataAssetsOf(world, registry, world.platform, {schemaChanges: "strict"});
        const controls = assets.load(TOUCH_CONTROLS_PATH, TouchControls);
        expect([controls.visibility, controls.rightStick, controls.buttons.map(button => [button.button, button.label]), controls.opacity]).toEqual([
            TouchControlsVisibility.Always, true, [[GamepadButton.South, "A"]], THREE_QUARTERS,
        ]);
        expect([controls.gyroStick, controls.gyroFullTiltDegrees, controls.gyroDeadzoneDegrees, controls.gyroXDirection, controls.gyroYDirection]).toEqual([
            DEFAULT_GYRO.stick, DEFAULT_GYRO.fullTiltDegrees, DEFAULT_GYRO.deadzoneDegrees, DEFAULT_GYRO.xDirection, DEFAULT_GYRO.yDirection,
        ]);
        expect([controls.placement, controls.reservedCssPx]).toEqual([TouchControlsPlacement.Overlay, FIT_RESERVED_TO_CONTROLS]);
        expect(assets.schemaChangesOf(TOUCH_CONTROLS_PATH)).toEqual([]);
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

    test("reads a switch from touch", () => {
        expect(readTouchControlsCommand(readerOf(TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES.switchedFromTouch))).toEqual({kind: "switchedFromTouch"});
    });

    test("rejects a layout with an unknown placement", () => {
        const commands = new HostCommands(), player = new MemoryHostCommandPlayer();
        commands.player = player;
        commands.beginRecord(commands.channel(TOUCH_CONTROLS_CHANNEL_NAME), TOUCH_CONTROLS_OPCODES.showLayout);
        for (let field = 0; field < SHOW_LAYOUT_FIELDS.buttonCount; field++) commands.pushField(field === SHOW_LAYOUT_FIELDS.placement ? UNKNOWN_PLACEMENT : FIRST_ENUM_MEMBER);
        commands.pushField(NO_BUTTONS);
        commands.playBack();
        const reader = new HostCommandReader();
        reader.reset(player.batches[0]);
        reader.next();
        expect(() => readTouchControlsCommand(reader)).toThrow("placement");
    });

    test("rejects a record of another channel or an unknown opcode", () => {
        expect(() => readTouchControlsCommand(readerOf(OTHER_CHANNEL, TOUCH_CONTROLS_OPCODES.remove))).toThrow(OTHER_CHANNEL);
        expect(() => readTouchControlsCommand(readerOf(TOUCH_CONTROLS_CHANNEL_NAME, UNKNOWN_OPCODE))).toThrow(String(UNKNOWN_OPCODE));
    });
});
