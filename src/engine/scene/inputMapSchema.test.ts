import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core/world";
import {GamepadAxis, GamepadAxisDirection} from "../input/gamepadAxis";
import {GamepadButton} from "../input/gamepadButton";
import {GamepadLayout, GamepadLayoutAxis, GamepadLayoutButton, GamepadLayouts} from "../input/gamepadLayouts";
import {DEFAULT_STICK_REPEAT_DELAY_MS, DEFAULT_STICK_REPEAT_INTERVAL_MS, GamepadSettings} from "../input/gamepadSettings";
import {Input} from "../input/input";
import {GamepadAxisBinding, InputMap, InputMapAction, KeyChord} from "../input/inputMap";
import {resolveInputActions} from "../input/inputActionResolution";
import {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {NO_MODIFIERS} from "../input/inputEvent";
import {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {DATA_ASSET_FORMAT, DATA_ASSET_VERSION, dataAssetDocumentText, newDataAssetDocument} from "./dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "./dataAssets";
import {registerEngineComponentSchemas} from "./engineComponentSchemas";
import {GAMEPAD_AXIS_DIRECTION_FIELD_TYPE, GAMEPAD_AXIS_FIELD_TYPE, GAMEPAD_BUTTON_FIELD_TYPE} from "./inputMapSchema";
import type {SceneFieldValues} from "./sceneDocument";

const INPUT_PATH = "assets/input.asset.json";
const LAYOUTS_PATH = "assets/gamepadLayouts.asset.json";
const SETTINGS_PATH = "assets/gamepadSettings.asset.json";
const SAVED_STICK_DEADZONE = 0.3;
const SAVED_TRIGGER_DEADZONE = 0.15;
const RAW_SOUTH = 2;
const RAW_LEFT_Y = 1;
const QUIT_ACTIONS = {quit: "quit", look: "look"} as const;
const HALF_DEFLECTION = 0.5;

const SAVED_FIELDS: SceneFieldValues = {
    actions: [
        {name: "quit", keys: ["Escape"], chords: [{key: "C", ctrl: true, alt: false, shift: false, meta: false}], buttons: [], gamepadButtons: [], gamepadAxes: [], taps: false},
        {name: "look", keys: [], chords: [], buttons: ["Left"], gamepadButtons: [], gamepadAxes: [], taps: true},
    ],
};

const PAD_FIELDS: SceneFieldValues = {
    actions: [
        {name: "jump", keys: [], chords: [], buttons: [], gamepadButtons: ["South", "RightTrigger"], gamepadAxes: [{axis: "LeftY", direction: "Negative", threshold: HALF_DEFLECTION}], taps: false},
    ],
};

const FIELDS_SAVED_BEFORE_PAD_BINDINGS: SceneFieldValues = {
    actions: [
        {name: "quit", keys: ["Escape"], chords: [{key: "C", ctrl: true, alt: false, shift: false, meta: false}], buttons: ["Left"]},
    ],
};

const LAYOUTS_FIELDS: SceneFieldValues = {
    layouts: [{idContains: "Generic USB", buttons: [{button: "South", raw: RAW_SOUTH}], axes: [{axis: "LeftY", raw: RAW_LEFT_Y, inverted: true}]}],
};

function engineRegistry(): ComponentSchemaRegistry {
    const registry = new ComponentSchemaRegistry();
    registerEngineComponentSchemas(registry);
    return registry;
}

function assetText(fields: SceneFieldValues): string {
    return dataAssetDocumentText(newDataAssetDocument("InputMap", fields));
}

function worldWithFile(text: string): World {
    return new World({platform: new MemoryPlatform({files: {[INPUT_PATH]: text}})});
}

function loadInputMap(world: World, registry: ComponentSchemaRegistry): InputMap {
    return dataAssetsOf(world, registry).load(INPUT_PATH, InputMap);
}

describe("InputMap data asset", () => {
    test("loads into typed actions and chords, and saves back to the same text", () => {
        const registry = engineRegistry();
        const text = assetText(SAVED_FIELDS);
        const map = loadInputMap(worldWithFile(text), registry);
        const [quit, look] = map.actions;
        expect(quit instanceof InputMapAction && quit.chords[0] instanceof KeyChord).toBe(true);
        expect([quit.name, quit.keys, quit.chords[0].key, quit.chords[0].ctrl, look.buttons, look.taps]).toEqual(["quit", [Key.Escape], Key.C, true, [PointerButton.Left], true]);
        expect(serializeDataAsset(registry, map)).toBe(text);
    });

    test("an action may leave out the bindings it does not use", () => {
        const text = JSON.stringify({format: DATA_ASSET_FORMAT, version: DATA_ASSET_VERSION, type: "InputMap", fields: {actions: [{name: "jump", keys: ["Space"]}]}});
        const [jump] = loadInputMap(worldWithFile(text), engineRegistry()).actions;
        expect([jump.keys, jump.chords, jump.buttons, jump.gamepadButtons, jump.gamepadAxes, jump.taps]).toEqual([[Key.Space], [], [], [], [], false]);
    });

    test("pad buttons and axis bindings load by name and save back to the same text", () => {
        const registry = engineRegistry();
        const text = assetText(PAD_FIELDS);
        const map = loadInputMap(worldWithFile(text), registry);
        const [jump] = map.actions;
        const [axis] = jump.gamepadAxes;
        expect(axis instanceof GamepadAxisBinding).toBe(true);
        expect([jump.gamepadButtons, axis.axis, axis.direction, axis.threshold])
            .toEqual([[GamepadButton.South, GamepadButton.RightTrigger], GamepadAxis.LeftY, GamepadAxisDirection.Negative, HALF_DEFLECTION]);
        expect(serializeDataAsset(registry, map)).toBe(text);
    });

    test("an asset saved before pad bindings existed loads in strict mode with no pad bindings and no schema changes", () => {
        const world = worldWithFile(assetText(FIELDS_SAVED_BEFORE_PAD_BINDINGS));
        const assets = dataAssetsOf(world, engineRegistry(), world.platform, {schemaChanges: "strict"});
        const [quit] = assets.load(INPUT_PATH, InputMap).actions;
        expect([quit.keys, quit.chords[0].key, quit.buttons, quit.gamepadButtons, quit.gamepadAxes]).toEqual([[Key.Escape], Key.C, [PointerButton.Left], [], []]);
        expect(assets.schemaChangesOf(INPUT_PATH)).toEqual([]);
    });

    test("pad enum field types list only the member names, not the numeric reverse mappings", () => {
        expect(GAMEPAD_BUTTON_FIELD_TYPE.members.map(member => member.name)).toEqual(Object.keys(GamepadButton).filter(name => Number.isNaN(Number(name))));
        expect(GAMEPAD_AXIS_FIELD_TYPE.members).toEqual([
            {name: "LeftX", value: GamepadAxis.LeftX},
            {name: "LeftY", value: GamepadAxis.LeftY},
            {name: "RightX", value: GamepadAxis.RightX},
            {name: "RightY", value: GamepadAxis.RightY},
        ]);
        expect(GAMEPAD_AXIS_DIRECTION_FIELD_TYPE.members).toEqual([
            {name: "Positive", value: GamepadAxisDirection.Positive},
            {name: "Negative", value: GamepadAxisDirection.Negative},
        ]);
    });

    test("a pad button name the engine does not know fails the load, naming the field", () => {
        const text = assetText({actions: [{name: "jump", keys: [], chords: [], buttons: [], gamepadButtons: ["A"], gamepadAxes: []}]});
        expect(() => loadInputMap(worldWithFile(text), engineRegistry())).toThrow("InputMap.actions[0].gamepadButtons[0]");
    });

    test("a key name the engine does not know fails the load, naming the field", () => {
        const text = assetText({actions: [{name: "jump", keys: ["Spacebar"], chords: [], buttons: []}]});
        expect(() => loadInputMap(worldWithFile(text), engineRegistry())).toThrow("InputMap.actions[0].keys[0]");
    });

    test("a loaded map drives the world's Input once it is a resource", () => {
        const world = worldWithFile(assetText(SAVED_FIELDS));
        world.resources.insert(loadInputMap(world, engineRegistry()));
        const actions = resolveInputActions(world, QUIT_ACTIONS);
        const input = world.resources.get(Input);
        input.enqueue({type: "keyDown", key: Key.C, repeat: false, ...NO_MODIFIERS, ctrl: true});
        world.step();
        expect(input.actionPressed(actions.quit)).toBe(true);
    });
});

describe("GamepadLayouts data asset", () => {
    test("loads the saved shape into typed layouts and saves back to the same text", () => {
        const registry = engineRegistry();
        const text = dataAssetDocumentText(newDataAssetDocument("GamepadLayouts", LAYOUTS_FIELDS));
        const world = new World({platform: new MemoryPlatform({files: {[LAYOUTS_PATH]: text}})});
        const loaded = dataAssetsOf(world, registry).load(LAYOUTS_PATH, GamepadLayouts);
        const [layout] = loaded.layouts;
        const [button] = layout.buttons;
        const [axis] = layout.axes;
        expect([layout instanceof GamepadLayout, button instanceof GamepadLayoutButton, axis instanceof GamepadLayoutAxis]).toEqual([true, true, true]);
        expect([layout.idContains, button.button, button.raw, axis.axis, axis.raw, axis.inverted])
            .toEqual(["Generic USB", GamepadButton.South, RAW_SOUTH, GamepadAxis.LeftY, RAW_LEFT_Y, true]);
        expect(serializeDataAsset(registry, loaded)).toBe(text);
    });
});

describe("GamepadSettings data asset", () => {
    test("an asset saved before the stick repeat fields existed loads in strict mode with the default stick repeat timing and no schema changes", () => {
        const text = dataAssetDocumentText(newDataAssetDocument("GamepadSettings", {stickDeadzone: SAVED_STICK_DEADZONE, triggerDeadzone: SAVED_TRIGGER_DEADZONE}));
        const world = new World({platform: new MemoryPlatform({files: {[SETTINGS_PATH]: text}})});
        const assets = dataAssetsOf(world, engineRegistry(), world.platform, {schemaChanges: "strict"});
        const settings = assets.load(SETTINGS_PATH, GamepadSettings);
        expect([settings.stickDeadzone, settings.triggerDeadzone, settings.stickRepeatDelayMs, settings.stickRepeatIntervalMs])
            .toEqual([SAVED_STICK_DEADZONE, SAVED_TRIGGER_DEADZONE, DEFAULT_STICK_REPEAT_DELAY_MS, DEFAULT_STICK_REPEAT_INTERVAL_MS]);
        expect(assets.schemaChangesOf(SETTINGS_PATH)).toEqual([]);
    });
});
