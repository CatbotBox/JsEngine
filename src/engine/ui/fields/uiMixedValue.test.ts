import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystems";
import {UiColorField} from "./uiColorField";
import {UI_COLOR_FIELD_SYSTEMS} from "./uiColorFieldSystems";
import {colorPickerOf} from "./uiColorPickerPopup";
import {UI_DRAW_FILL, UI_DRAW_FLOATS, UI_DRAW_TEXT, UI_DRAW_Y, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiDropdown} from "../dropdown/uiDropdown";
import {UI_DROPDOWN_SYSTEMS} from "../dropdown/uiDropdownSystems";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiLayout} from "../node/uiLayout";
import {UiNumberField} from "./uiNumberField";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystems";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupSystems";
import {MIXED_VALUE_TEXT} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {UiToggle} from "../controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../controls/uiToggleSystems";
import {UiVectorField} from "./uiVectorField";
import {vectorAxisBit} from "./uiVectorFieldAxes";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {UI_VECTOR_FIELD_SYSTEMS} from "./uiVectorFieldSystems";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 12;
const X_AXIS = 0;
const Z_AXIS = 2;
const TINT = 0xFF8800;
const MIXED_SWATCH = "▒▒";

function tap(key: Key): InputEvent[] {
    return [{type: "keyDown", key, repeat: false, ...NO_MODIFIERS}, {type: "keyUp", key, ...NO_MODIFIERS}];
}

describe("mixed values", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        const input = world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function component<T extends Component>(entity: Entity, ctor: new () => T): T {
        return entityManager.getComponent<T>(entity, ctor)!;
    }

    function node(name: string, components: Component[]): Entity {
        const entity = entityManager.createEntity(name, [...components, new Parent(root)]);
        component(root, Children).addChild(entity);
        world.step();
        world.step();
        return entity;
    }

    function focus(entity: Entity): void {
        world.resources.getOrCreate(UiFocus).focus(entity);
        frame();
    }

    function rowTexts(row: number): string[] {
        world.step();
        const list = world.resources.get(UiDrawList);
        const texts: string[] = [];
        for (let command = 0; command < list.count; command++) {
            if (list.kinds[command] !== UI_DRAW_TEXT || list.geometry[command * UI_DRAW_FLOATS + UI_DRAW_Y] !== row) continue;
            const start = list.glyphStarts[command];
            texts.push(String.fromCodePoint(...list.glyphs.subarray(start, start + list.glyphCounts[command])));
        }
        return texts;
    }

    function flatButton(): UiButton {
        return Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        world.getOrCreateSystem(UiDrawListSystem);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS,
            ...UI_DROPDOWN_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS]);
        entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"}), new Children()]);
    });

    test("a mixed toggle draws [-], and a click turns it on, clears mixed and emits one change", () => {
        const toggle = node("visible", [Object.assign(new UiToggle(), {mixed: true}), flatButton(), new UiText()]);
        expect(rowTexts(0)).toEqual(["[-]"]);
        focus(toggle);
        expect([frame(...tap(Key.Enter)), component(toggle, UiToggle).on, component(toggle, UiToggle).mixed]).toEqual([["change visible"], true, false]);
        expect(rowTexts(0)).toEqual(["[x]"]);
    });

    test("a mixed number field shows the mixed text until an edit sets one value, even the value it held", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 2, mixed: true})]);
        expect(component(speed, UiTextField).text).toBe(MIXED_VALUE_TEXT);
        focus(speed);
        frame(...tap(Key.Tab));
        expect(component(speed, UiNumberField).mixed).toBe(true);
        focus(speed);
        expect(frame({type: "text", text: "2"}, ...tap(Key.Enter))).toEqual(["change speed"]);
        expect([component(speed, UiNumberField).value, component(speed, UiNumberField).mixed, component(speed, UiTextField).text]).toEqual([2, false, "2"]);
    });

    test("Up on a mixed number field steps from its value, clears mixed and emits a change", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 3, mixed: true})]);
        focus(speed);
        expect([frame(...tap(Key.Up)), component(speed, UiNumberField).value, component(speed, UiNumberField).mixed]).toEqual([["change speed"], 4, false]);
    });

    test("a vector field shows the mixed text on its mixed axes only, and editing one clears only that axis", () => {
        const position = node("position", [Object.assign(new UiVectorField(), {x: 1, z: 1, mixedAxes: vectorAxisBit(X_AXIS) | vectorAxisBit(Z_AXIS)})]);
        const values = component(position, UiVectorFieldState).values;
        expect(values.map(axis => component(axis, UiTextField).text)).toEqual([MIXED_VALUE_TEXT, "0.00", MIXED_VALUE_TEXT]);
        focus(values[Z_AXIS]);
        expect(frame(...tap(Key.Up))).toEqual(["change position.z", "change position"]);
        frame();
        expect([component(position, UiVectorField).z, component(position, UiVectorField).mixedAxes]).toEqual([1.1, vectorAxisBit(X_AXIS)]);
        expect(values.map(axis => component(axis, UiTextField).text)).toEqual([MIXED_VALUE_TEXT, "0.00", "1.10"]);
    });

    test("a mixed dropdown shows the mixed text, and choosing its selected option sets that option and emits a change", () => {
        const layer = node("layer", [Object.assign(new UiDropdown(), {options: ["Default", "UI"], selected: 1, mixed: true}), flatButton()]);
        expect(component(layer, UiText).text).toBe(MIXED_VALUE_TEXT);
        focus(layer);
        frame(...tap(Key.Enter));
        frame();
        expect([frame(...tap(Key.Enter)), component(layer, UiDropdown).selected, component(layer, UiDropdown).mixed]).toEqual([["change layer"], 1, false]);
        expect(component(layer, UiText).text).toBe("UI");
    });

    test("a mixed colour field draws a hatched swatch and the mixed text, and Escape in its picker keeps it mixed", () => {
        const tint = node("tint", [Object.assign(new UiColorField(), {value: TINT, mixed: true}), flatButton()]);
        const list = () => world.resources.get(UiDrawList);
        expect([rowTexts(0), Array.from(list().kinds.subarray(0, list().count)).includes(UI_DRAW_FILL)]).toEqual([[MIXED_SWATCH, MIXED_VALUE_TEXT], false]);
        focus(tint);
        frame(...tap(Key.Enter));
        frame();
        frame(...tap(Key.Down));
        expect(component(tint, UiColorField).mixed).toBe(false);
        expect(frame(...tap(Key.Escape))).toEqual(["change tint"]);
        expect([component(tint, UiColorField).value, component(tint, UiColorField).mixed, colorPickerOf(world, tint)]).toEqual([TINT, true, undefined]);
    });
});
