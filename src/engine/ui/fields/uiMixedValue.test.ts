import {beforeEach, describe, expect, test} from "../../testing/harness";
import {createUiTestWorld, drawnTextsOf, fixedWidth, stepWith, tapKey} from "../../testing/uiTestRig";
import type {Component, Entity, EntityManager, World} from "../../core";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {HALF} from "../../math/units";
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
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiLayout} from "../node/uiLayout";
import {UiNumberField} from "./uiNumberField";
import {NUMBER_FIELD_SHIFT_STEPS} from "./uiNumberFieldKeys";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystem";
import {UI_POPUP_SYSTEMS} from "../popup/uiPopupDismissSystem";
import {UiRect} from "../node/uiRect";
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
const PRESS_X = 2;
const FIRST_ROW_Y = 0;
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number): InputEvent {
    if (type === "pointerMove") return {type, x, y: FIRST_ROW_Y, ...NO_MODIFIERS};
    return {type, button: PointerButton.Left, x, y: FIRST_ROW_Y, ...NO_MODIFIERS};
}

describe("mixed values", () => {
    let world: World;
    let entityManager: EntityManager;
    let root: Entity;

    function frame(...events: readonly InputEvent[]): string[] {
        stepWith(world, events);
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function steps(): string[] {
        return world.resources.get(UiEvents).of("step").map(step => `${entityManager.nameOf(step.target)} ${step.index}: ${step.steps}${step.begins ? " begins" : ""}`);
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
        return drawnTextsOf(world.resources.get(UiDrawList)).filter(drawn => drawn.y === row).map(drawn => drawn.text);
    }

    function flatButton(): UiButton {
        return Object.assign(new UiButton(), {border: "none", paddingX: 0, foreground: TextColor.WHITE});
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([UiDrawListSystem, ...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS,
            ...UI_DROPDOWN_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
        root = entityManager.createEntity("root", [Object.assign(new UiLayout(), {align: "start"}), new Children()]);
    });

    test("a mixed toggle draws [-], and a click turns it on, clears mixed and emits one change", () => {
        const toggle = node("visible", [Object.assign(new UiToggle(), {mixed: true}), flatButton(), new UiText()]);
        expect(rowTexts(0)).toEqual(["[-]"]);
        focus(toggle);
        expect([frame(...tapKey(Key.Enter)), component(toggle, UiToggle).on, component(toggle, UiToggle).mixed]).toEqual([["change visible"], true, false]);
        expect(rowTexts(0)).toEqual(["[x]"]);
    });

    test("a mixed number field shows the mixed text until an edit sets one value, even the value it held", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 2, mixed: true})]);
        expect(component(speed, UiTextField).text).toBe(MIXED_VALUE_TEXT);
        focus(speed);
        frame(...tapKey(Key.Tab));
        expect(component(speed, UiNumberField).mixed).toBe(true);
        focus(speed);
        expect(frame({type: "text", text: "2"}, ...tapKey(Key.Enter))).toEqual(["change speed"]);
        expect([component(speed, UiNumberField).value, component(speed, UiNumberField).mixed, component(speed, UiTextField).text]).toEqual([2, false, "2"]);
    });

    test("Up and Down on a mixed number field report the steps and leave its value mixed; after typing they step from the typed value", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 3, mixed: true})]);
        focus(speed);
        expect([frame(...tapKey(Key.Up)), steps()]).toEqual([[], [`speed ${NO_ROW_INDEX}: 1 begins`]]);
        expect([frame(...tapKey(Key.Down, SHIFT)), steps()]).toEqual([[], [`speed ${NO_ROW_INDEX}: ${-NUMBER_FIELD_SHIFT_STEPS} begins`]]);
        expect([component(speed, UiNumberField).value, component(speed, UiNumberField).mixed, component(speed, UiTextField).text]).toEqual([3, true, MIXED_VALUE_TEXT]);
        frame({type: "text", text: "7"});
        expect([frame(...tapKey(Key.Up)), steps(), component(speed, UiNumberField).value, component(speed, UiNumberField).mixed]).toEqual([["change speed"], [], 8, false]);
    });

    test("dragging a mixed number field reports the steps since the press, also once the field stopped being mixed", () => {
        const speed = node("speed", [Object.assign(new UiNumberField(), {value: 3, mixed: true}), fixedWidth(SCREEN_WIDTH)]);
        const drags = [[pointer("pointerMove", PRESS_X), pointer("pointerDown", PRESS_X)], [pointer("pointerMove", PRESS_X + 2)], [pointer("pointerMove", PRESS_X + 2)], [pointer("pointerMove", PRESS_X + 5)]];
        expect(drags.map(events => [frame(...events), steps()])).toEqual([[[], []], [[], [`speed ${NO_ROW_INDEX}: 2 begins`]], [[], []], [[], [`speed ${NO_ROW_INDEX}: 5`]]]);
        component(speed, UiNumberField).mixed = false;
        expect([frame(pointer("pointerMove", PRESS_X)), steps(), component(speed, UiNumberField).value]).toEqual([[], [`speed ${NO_ROW_INDEX}: 0`], 3]);
        frame(pointer("pointerUp", PRESS_X));
    });

    test("a mixed vector axis reports its steps with its index, stepped by key or dragged by its label", () => {
        const position = node("position", [Object.assign(new UiVectorField(), {x: 1, z: 1, mixedAxes: vectorAxisBit(Z_AXIS)}), fixedWidth(SCREEN_WIDTH)]);
        const parts = component(position, UiVectorFieldState);
        focus(parts.values[Z_AXIS]);
        expect([frame(...tapKey(Key.Up)), steps()]).toEqual([[], [`position.z ${NO_ROW_INDEX}: 1 begins`, `position ${Z_AXIS}: 1 begins`]]);
        const label = component(parts.labels[Z_AXIS], UiRect), x = label.x + label.width * HALF;
        frame(pointer("pointerMove", x), pointer("pointerDown", x));
        expect([frame(pointer("pointerMove", x - 3)), steps()]).toEqual([[], [`position ${Z_AXIS}: -3 begins`]]);
        frame(pointer("pointerUp", x - 3));
        expect([component(position, UiVectorField).z, component(position, UiVectorField).mixedAxes]).toEqual([1, vectorAxisBit(Z_AXIS)]);
    });

    test("a vector field shows the mixed text on its mixed axes only, and editing one clears only that axis", () => {
        const position = node("position", [Object.assign(new UiVectorField(), {x: 1, z: 1, mixedAxes: vectorAxisBit(X_AXIS) | vectorAxisBit(Z_AXIS)})]);
        const values = component(position, UiVectorFieldState).values;
        expect(values.map(axis => component(axis, UiTextField).text)).toEqual([MIXED_VALUE_TEXT, "0.00", MIXED_VALUE_TEXT]);
        focus(values[Z_AXIS]);
        expect(frame({type: "text", text: "1.1"}, ...tapKey(Key.Enter))).toEqual(["change position.z", "change position"]);
        frame();
        expect([component(position, UiVectorField).z, component(position, UiVectorField).mixedAxes]).toEqual([1.1, vectorAxisBit(X_AXIS)]);
        expect(values.map(axis => component(axis, UiTextField).text)).toEqual([MIXED_VALUE_TEXT, "0.00", "1.10"]);
    });

    test("a mixed dropdown shows the mixed text, and choosing its selected option sets that option and emits a change", () => {
        const layer = node("layer", [Object.assign(new UiDropdown(), {options: ["Default", "UI"], selected: 1, mixed: true}), flatButton()]);
        expect(component(layer, UiText).text).toBe(MIXED_VALUE_TEXT);
        focus(layer);
        frame(...tapKey(Key.Enter));
        frame();
        expect([frame(...tapKey(Key.Enter)), component(layer, UiDropdown).selected, component(layer, UiDropdown).mixed]).toEqual([["change layer"], 1, false]);
        expect(component(layer, UiText).text).toBe("UI");
    });

    test("a mixed colour field draws a hatched swatch and the mixed text, and Escape in its picker keeps it mixed", () => {
        const tint = node("tint", [Object.assign(new UiColorField(), {value: TINT, mixed: true}), flatButton()]);
        const list = () => world.resources.get(UiDrawList);
        expect([rowTexts(0), Array.from(list().kinds.subarray(0, list().count)).includes(UI_DRAW_FILL)]).toEqual([[MIXED_SWATCH, MIXED_VALUE_TEXT], false]);
        focus(tint);
        frame(...tapKey(Key.Enter));
        frame();
        frame(...tapKey(Key.Down));
        expect(component(tint, UiColorField).mixed).toBe(false);
        expect(frame(...tapKey(Key.Escape))).toEqual(["change tint"]);
        expect([component(tint, UiColorField).value, component(tint, UiColorField).mixed, colorPickerOf(world, tint)]).toEqual([TINT, true, undefined]);
    });
});
