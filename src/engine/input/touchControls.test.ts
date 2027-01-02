import {describe, expect, test} from "../testing/harness";
import {keyDown, padConnected} from "../testing/inputEvents";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {MemoryHostCommandPlayer} from "../testing/memoryHostCommandPlayer";
import {createSystems} from "../core/createSystems";
import {World} from "../core/world";
import {HostCommandReader} from "../hostCommands/hostCommandReader";
import {HostCommands} from "../hostCommands/hostCommands";
import {GamepadButton} from "./gamepadButton";
import {GAMEPAD_SLOT_LIMIT} from "./inputEvent";
import type {InputEvent} from "./inputEvent";
import {Input} from "./input";
import {Key} from "./key";
import {TouchControls, TouchControlsButton} from "./touchControls";
import {readTouchControlsCommand} from "./touchControlsCommandDecoding";
import type {TouchControlsCommand, TouchControlsLayout} from "./touchControlsCommandDecoding";
import {SHOW_LAYOUT_FIELDS, TOUCH_CONTROLS_CHANNEL_NAME, TOUCH_CONTROLS_OPCODES, TOUCH_CONTROLS_PAD} from "./touchControlsCommands";
import {TOUCH_CONTROL_SYSTEMS} from "./touchControlSystems";
import {FIT_RESERVED_TO_CONTROLS, TouchControlsPlacement} from "./touchControlsPlacement";
import {TouchStickStyle} from "./touchControlsStickStyle";
import {TouchControlsVisibility} from "./touchControlsVisibility";
import {DEFAULT_GYRO_DEADZONE_DEGREES, DEFAULT_GYRO_FULL_TILT_DEGREES, TouchGyroDirection, TouchGyroMode} from "./touchControlsGyro";
import type {TouchControlsGyroLayout} from "./touchControlsCommandDecoding";
import {ComponentSchemaRegistry} from "../scene/componentSchemaRegistry";
import {dataAssetDocumentText, newDataAssetDocument} from "../scene/dataAssetDocument";
import {dataAssetsOf} from "../scene/dataAssets";
import {registerEngineComponentSchemas} from "../scene/engineComponentSchemas";
import {HALF} from "../math/units";
import {UiTouchTargets} from "../ui/input/uiTouchTargets";

const MOVE_LABEL = "MOVE";
const QUIET_FRAMES = 3;
const THREE_QUARTERS = 0.75;
const ACCENTED_LABEL = "Sauté ▶";
const OTHER_CHANNEL = "audio";
const UNKNOWN_OPCODE = 99;
const STEEP_FULL_TILT_DEGREES = 15;
const WIDE_DEADZONE_DEGREES = 6;
const TOUCH_CONTROLS_PATH = "assets/touchControls.asset.json";
const RESERVED_CSS_PX = 120;
const UNKNOWN_PLACEMENT = 7;
const FIRST_ENUM_MEMBER = 0;
const NO_BUTTONS = 0;
const TOUCH_PAD_CONNECTED = padConnected(TOUCH_CONTROLS_PAD);
const KEY_DOWN = keyDown(Key.Z);
const DEFAULT_GYRO: TouchControlsGyroLayout = {
    mode: TouchGyroMode.Off,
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

describe("TouchControlsSystem", () => {
    test("the touch pad is the last gamepad slot, so browser pads keep their own slots", () => {
        expect(TOUCH_CONTROLS_PAD).toBe(GAMEPAD_SLOT_LIMIT - 1);
    });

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
                leftStickStyle: TouchStickStyle.Stick,
                rightStick: true,
                leftStickLabel: MOVE_LABEL,
                rightStickLabel: "",
                opacity: THREE_QUARTERS,
                gyro: DEFAULT_GYRO,
                placement: TouchControlsPlacement.Overlay,
                reservedCssPx: FIT_RESERVED_TO_CONTROLS,
                buttons: [{button: GamepadButton.South, label: ACCENTED_LABEL}, {button: GamepadButton.Start, label: ""}],
            },
        }]);
    });

    test("the places of the interface are sent once for each change, and again with a new layout after a removal", () => {
        const {world, player} = touchWorld(), sent = (): unknown[] => decodedCommands(player).flatMap(command => command.kind === "interfaceRects" ? [command.rects] : []), targets = world.resources.getOrCreate(UiTouchTargets);
        world.resources.getOrCreate(TouchControls);
        stepFrames(world, QUIET_FRAMES);
        expect(sent()).toEqual([]);
        targets.show([0.25, 0.5, 0.125, 0.25]);
        stepFrames(world, QUIET_FRAMES);
        targets.show([0.25, 0.5, 0.125, 0.25]);
        stepFrames(world, QUIET_FRAMES);
        const button = [{left: 0.25, top: 0.5, width: 0.125, height: 0.25}];
        expect(sent()).toEqual([button]);
        world.resources.remove(TouchControls);
        world.step();
        world.resources.getOrCreate(TouchControls);
        world.step();
        expect(sent()).toEqual([button, button]);
        targets.show([]);
        world.step();
        expect(sent()).toEqual([button, button, []]);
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

    test("changing any setting sends the layout again with it", () => {
        const {world, player} = touchWorld();
        const controls = world.resources.getOrCreate(TouchControls);
        world.step();
        const layout = () => {
            const [command] = decodedCommands(player);
            player.clear();
            return command?.kind === "showLayout" ? command.layout : command;
        };
        let sent = layout() as TouchControlsLayout;
        expect(sent).toEqual({
            visibility: TouchControlsVisibility.Auto, leftStick: true, leftStickStyle: TouchStickStyle.Stick, rightStick: false, leftStickLabel: "", rightStickLabel: "", opacity: HALF, gyro: DEFAULT_GYRO,
            placement: TouchControlsPlacement.Overlay, reservedCssPx: FIT_RESERVED_TO_CONTROLS, buttons: [],
        });
        const changes: readonly (readonly [Partial<TouchControls>, Partial<TouchControlsLayout>, Partial<TouchControlsGyroLayout>])[] = [
            [{leftStickStyle: TouchStickStyle.TrackLevers}, {leftStickStyle: TouchStickStyle.TrackLevers}, {}],
            [{leftStick: false}, {leftStick: false}, {}],
            [{rightStickLabel: MOVE_LABEL}, {rightStickLabel: MOVE_LABEL}, {}],
            [{opacity: THREE_QUARTERS}, {opacity: THREE_QUARTERS}, {}],
            [{gyroMode: TouchGyroMode.Automatic}, {}, {mode: TouchGyroMode.Automatic}],
            [{gyroFullTiltDegrees: STEEP_FULL_TILT_DEGREES}, {}, {fullTiltDegrees: STEEP_FULL_TILT_DEGREES}],
            [{gyroDeadzoneDegrees: WIDE_DEADZONE_DEGREES}, {}, {deadzoneDegrees: WIDE_DEADZONE_DEGREES}],
            [{gyroXDirection: TouchGyroDirection.Inverted}, {}, {xDirection: TouchGyroDirection.Inverted}],
            [{gyroYDirection: TouchGyroDirection.Inverted}, {}, {yDirection: TouchGyroDirection.Inverted}],
            [{placement: TouchControlsPlacement.Beside}, {placement: TouchControlsPlacement.Beside}, {}],
            [{reservedCssPx: RESERVED_CSS_PX}, {reservedCssPx: RESERVED_CSS_PX}, {}],
        ];
        for (const [change, layoutChange, gyroChange] of changes) {
            Object.assign(controls, change);
            stepFrames(world, QUIET_FRAMES);
            sent = {...sent, ...layoutChange, gyro: {...sent.gyro, ...gyroChange}};
            expect(player.batchCount).toBe(1);
            expect(layout()).toEqual(sent);
        }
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
        expect([controls.gyroMode, controls.gyroFullTiltDegrees, controls.gyroDeadzoneDegrees, controls.gyroXDirection, controls.gyroYDirection]).toEqual([
            DEFAULT_GYRO.mode, DEFAULT_GYRO.fullTiltDegrees, DEFAULT_GYRO.deadzoneDegrees, DEFAULT_GYRO.xDirection, DEFAULT_GYRO.yDirection,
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
