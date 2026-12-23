import {beforeEach, describe, expect, test} from "../../testing/harness";
import {changesAfter, componentOf, createUiTestWorld, drawnTextsOf, focusOn, spawnRoot, tapKey} from "../../testing/uiTestRig";
import type {Component, Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {UiButton} from "../controls/uiButton";
import {UI_BUTTON_SYSTEMS} from "../controls/uiButtonSystem";
import {UiColorField} from "./uiColorField";
import {UI_COLOR_FIELD_SYSTEMS} from "./uiColorFieldSystem";
import {colorPickerOf} from "./uiColorPickerPopup";
import {UI_DRAW_FILL, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiDropdown} from "../dropdown/uiDropdown";
import {UI_DROPDOWN_SYSTEMS} from "../dropdown/uiDropdownSystem";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiNumberField} from "./uiNumberField";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystem";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {MIXED_VALUE_TEXT} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {UiToggle} from "../controls/uiToggle";
import {UI_TOGGLE_SYSTEMS} from "../controls/uiToggleSystem";
import {UiVectorField} from "./uiVectorField";
import {vectorAxisBit} from "./uiVectorFieldAxes";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {UI_VECTOR_FIELD_SYSTEMS} from "./uiVectorFieldSystem";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 12;
const X_AXIS = 0;
const Z_AXIS = 2;
const TINT = 0xFF8800;
const MIXED_SWATCH = "▒▒";

describe("mixed values", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        return changesAfter(world, events);
    }

    function node(name: string, components: Component[]): Entity {
        const entity = entityManager.createEntity(name, [...components, new Parent(root)]);
        componentOf(entityManager, root, Children).addChild(entity);
        world.step();
        world.step();
        return entity;
    }

    function rowTexts(row: number): string[] {
        world.step();
        return drawnTextsOf(world.resources.get(UiDrawList)).filter(drawn => drawn.y === row).map(drawn => drawn.text);
    }

    function flatButton(): UiButton {
        return Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS,
            ...UI_DROPDOWN_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        root = spawnRoot(entityManager, []);
    });

    test("a mixed toggle draws [-], and a click turns it on, clears mixed and emits one change", () => {
        const toggle = node("visible", [Object.assign(new UiToggle(), {mixed: true}), flatButton(), new UiText()]);
        expect(rowTexts(0)).toEqual(["[-]"]);
        focusOn(world, toggle);
        expect([frame(...tapKey(Key.Enter)), componentOf(entityManager, toggle, UiToggle).on, componentOf(entityManager, toggle, UiToggle).mixed]).toEqual([["change visible"], true, false]);
        expect(rowTexts(0)).toEqual(["[x]"]);
    });

    test("a mixed number field shows the mixed text until an edit sets one value, even the value it held", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 2, mixed: true})]);
        expect(componentOf(entityManager, speed, UiTextField).text).toBe(MIXED_VALUE_TEXT);
        focusOn(world, speed);
        frame(...tapKey(Key.Tab));
        expect(componentOf(entityManager, speed, UiNumberField).mixed).toBe(true);
        focusOn(world, speed);
        expect(frame({type: "text", text: "2"}, ...tapKey(Key.Enter))).toEqual(["change speed"]);
        expect([componentOf(entityManager, speed, UiNumberField).value, componentOf(entityManager, speed, UiNumberField).mixed, componentOf(entityManager, speed, UiTextField).text]).toEqual([2, false, "2"]);
    });

    test("Up on a mixed number field steps from its value, clears mixed and emits a change", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 3, mixed: true})]);
        focusOn(world, speed);
        expect([frame(...tapKey(Key.Up)), componentOf(entityManager, speed, UiNumberField).value, componentOf(entityManager, speed, UiNumberField).mixed]).toEqual([["change speed"], 4, false]);
    });

    test("a vector field shows the mixed text on its mixed axes only, and editing one clears only that axis", () => {
        const position = node("position", [Object.assign(new UiVectorField(), {x: 1, z: 1, mixedAxes: vectorAxisBit(X_AXIS) | vectorAxisBit(Z_AXIS)})]);
        const values = componentOf(entityManager, position, UiVectorFieldState).values;
        expect(values.map(axis => componentOf(entityManager, axis, UiTextField).text)).toEqual([MIXED_VALUE_TEXT, "0.00", MIXED_VALUE_TEXT]);
        focusOn(world, values[Z_AXIS]);
        expect(frame(...tapKey(Key.Up))).toEqual(["change position.z", "change position"]);
        frame();
        expect([componentOf(entityManager, position, UiVectorField).z, componentOf(entityManager, position, UiVectorField).mixedAxes]).toEqual([1.1, vectorAxisBit(X_AXIS)]);
        expect(values.map(axis => componentOf(entityManager, axis, UiTextField).text)).toEqual([MIXED_VALUE_TEXT, "0.00", "1.10"]);
    });

    test("a mixed dropdown shows the mixed text, and choosing its selected option sets that option and emits a change", () => {
        const layer = node("layer", [Object.assign(new UiDropdown(), {options: ["Default", "UI"], selected: 1, mixed: true}), flatButton()]);
        expect(componentOf(entityManager, layer, UiText).text).toBe(MIXED_VALUE_TEXT);
        focusOn(world, layer);
        frame(...tapKey(Key.Enter));
        frame();
        expect([frame(...tapKey(Key.Enter)), componentOf(entityManager, layer, UiDropdown).selected, componentOf(entityManager, layer, UiDropdown).mixed]).toEqual([["change layer"], 1, false]);
        expect(componentOf(entityManager, layer, UiText).text).toBe("UI");
    });

    test("a mixed colour field draws a hatched swatch and the mixed text, and Escape in its picker keeps it mixed", () => {
        const tint = node("tint", [Object.assign(new UiColorField(), {value: TINT, mixed: true}), flatButton()]);
        const list = () => world.resources.get(UiDrawList);
        expect([rowTexts(0), Array.from(list().kinds.subarray(0, list().count)).includes(UI_DRAW_FILL)]).toEqual([[MIXED_SWATCH, MIXED_VALUE_TEXT], false]);
        focusOn(world, tint);
        frame(...tapKey(Key.Enter));
        frame();
        frame(...tapKey(Key.Down));
        expect(componentOf(entityManager, tint, UiColorField).mixed).toBe(false);
        expect(frame(...tapKey(Key.Escape))).toEqual(["change tint"]);
        expect([componentOf(entityManager, tint, UiColorField).value, componentOf(entityManager, tint, UiColorField).mixed, colorPickerOf(world, tint)]).toEqual([TINT, true, undefined]);
    });
});
