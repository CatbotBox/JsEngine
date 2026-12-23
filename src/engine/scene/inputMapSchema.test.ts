import {describe, expect, test} from "../testing/harness";
import {engineRegistry} from "../testing/engineRegistry";
import {pressKey} from "../testing/keyPresses";
import {MemoryPlatform} from "../testing/memoryPlatform";
import type {Resource, ResourceCtor} from "../core/resource";
import {World} from "../core/world";
import {GamepadAxis, GamepadAxisDirection} from "../input/gamepadAxis";
import {GamepadButton} from "../input/gamepadButton";
import {GamepadLayout, GamepadLayoutAxis, GamepadLayoutButton, GamepadLayouts} from "../input/gamepadLayouts";
import {Input} from "../input/input";
import {resolveInputActions} from "../input/inputActionResolution";
import {GamepadAxisBinding, InputMap, InputMapAction, KeyChord} from "../input/inputMap";
import {Key} from "../input/key";
import {PointerButton} from "../input/pointerButton";
import {dataAssetDocumentText, newDataAssetDocument} from "./dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "./dataAssets";
import {GAMEPAD_AXIS_DIRECTION_FIELD_TYPE, GAMEPAD_AXIS_FIELD_TYPE, GAMEPAD_BUTTON_FIELD_TYPE} from "./inputMapSchema";
import type {SceneFieldValues} from "./sceneDocument";

const ASSET_PATH = "assets/input.asset.json";
const REGISTRY = engineRegistry();
const UNUSED = {name: "", keys: [], chords: [], buttons: [], gamepadButtons: [], gamepadAxes: [], taps: false};

interface LoadedAsset<R> {
    readonly world: World;
    readonly asset: R;
    readonly text: string;
}

function loaded<R extends Resource>(type: ResourceCtor<R>, fields: SceneFieldValues): LoadedAsset<R> {
    const text = dataAssetDocumentText(newDataAssetDocument(type.name, fields));
    const world = new World({platform: new MemoryPlatform({files: {[ASSET_PATH]: text}})});
    return {world, asset: dataAssetsOf(world, REGISTRY).load(ASSET_PATH, type), text};
}

describe("input data assets", () => {
    test("an InputMap loads into typed actions, chords and pad bindings, and saves back to the same text", () => {
        const {asset, text} = loaded(InputMap, {actions: [
            {...UNUSED, name: "quit", keys: ["Escape"], chords: [{key: "C", ctrl: true, alt: false, shift: false, meta: false}]},
            {...UNUSED, name: "look", buttons: ["Left"], taps: true},
            {...UNUSED, name: "jump", gamepadButtons: ["South", "RightTrigger"], gamepadAxes: [{axis: "LeftY", direction: "Negative", threshold: 0.5}]},
        ]});
        const [quit, look, jump] = asset.actions, [axis] = jump.gamepadAxes;
        expect([quit instanceof InputMapAction, quit.chords[0] instanceof KeyChord, axis instanceof GamepadAxisBinding]).toEqual([true, true, true]);
        expect([quit.name, quit.keys, quit.chords[0].key, quit.chords[0].ctrl, look.buttons, look.taps]).toEqual(["quit", [Key.Escape], Key.C, true, [PointerButton.Left], true]);
        expect([jump.gamepadButtons, axis.axis, axis.direction, axis.threshold]).toEqual([[GamepadButton.South, GamepadButton.RightTrigger], GamepadAxis.LeftY, GamepadAxisDirection.Negative, 0.5]);
        expect(serializeDataAsset(REGISTRY, asset)).toBe(text);
    });

    test("an action may leave out the bindings it does not use, as assets saved before pad bindings do", () => {
        const [jump] = loaded(InputMap, {actions: [{name: "jump", keys: ["Space"]}]}).asset.actions;
        expect([jump.keys, jump.chords, jump.buttons, jump.gamepadButtons, jump.gamepadAxes, jump.taps]).toEqual([[Key.Space], [], [], [], [], false]);
    });

    test("pad enum field types list only the member names, not the numeric reverse mappings", () => {
        for (const type of [GAMEPAD_BUTTON_FIELD_TYPE, GAMEPAD_AXIS_FIELD_TYPE, GAMEPAD_AXIS_DIRECTION_FIELD_TYPE]) expect(type.members.filter(member => !Number.isNaN(Number(member.name)))).toEqual([]);
    });

    test("a key or pad button name the engine does not know fails the load, naming the field", () => {
        expect(() => loaded(InputMap, {actions: [{name: "jump", keys: ["Spacebar"]}]})).toThrow("InputMap.actions[0].keys[0]");
        expect(() => loaded(InputMap, {actions: [{name: "jump", gamepadButtons: ["A"]}]})).toThrow("InputMap.actions[0].gamepadButtons[0]");
    });

    test("a loaded map drives the world's Input once it is a resource", () => {
        const {world, asset} = loaded(InputMap, {actions: [{name: "quit", keys: ["Escape"]}]});
        world.resources.insert(asset);
        const {quit} = resolveInputActions(world, {quit: "quit"});
        pressKey(world, Key.Escape);
        world.step();
        expect(world.resources.get(Input).actionPressed(quit)).toBe(true);
    });

    test("GamepadLayouts loads into typed layouts and saves back to the same text", () => {
        const {asset, text} = loaded(GamepadLayouts, {layouts: [{idContains: "Generic USB", buttons: [{button: "South", raw: 2}], axes: [{axis: "LeftY", raw: 1, inverted: true}]}]});
        const [layout] = asset.layouts, [button] = layout.buttons, [axis] = layout.axes;
        expect([layout instanceof GamepadLayout, button instanceof GamepadLayoutButton, axis instanceof GamepadLayoutAxis]).toEqual([true, true, true]);
        expect([layout.idContains, button.button, button.raw, axis.axis, axis.raw, axis.inverted]).toEqual(["Generic USB", GamepadButton.South, 2, GamepadAxis.LeftY, 1, true]);
        expect(serializeDataAsset(REGISTRY, asset)).toBe(text);
    });
});
