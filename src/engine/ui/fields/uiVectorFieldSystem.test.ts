import {beforeEach, describe, expect, test} from "../../testing/harness";
import {ALT, changesAfter, componentOf, createUiTestWorld, CTRL, fixedWidth, focusOn, pointerAt, SHIFT, spawnRoot, tapKey, typeText} from "../../testing/uiTestRig";
import {NO_UI_STATE, UI_STATE_FOCUSED, UiState} from "../node/uiState";
import {NULL_ENTITY} from "../../core";
import type {Component, Entity, EntityManager, World} from "../../core";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {textFieldFitUnits} from "../text/textFieldGeometry";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystem";
import {SCRUB_UNITS_PER_STEP} from "./uiStepGesture";
import {UiRect} from "../node/uiRect";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {UiVectorField} from "./uiVectorField";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./uiVectorFieldPart";
import {UI_VECTOR_FIELD_SYSTEMS} from "./uiVectorFieldSystem";
import {UiVectorFieldState} from "./uiVectorFieldState";
import {builtInUiVectorFieldTheme, UiVectorFieldTheme} from "./uiVectorFieldTheme";
import {HALF} from "../../math/units";

const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 12;
const FIELD_WIDTH = 40;
const ROW_Y = 0;
const SCRUB_STEPS = 3;
const SETTLE_STEPS = 2;
const X_AXIS = 0;
const Y_AXIS = 1;
const Z_AXIS = 2;
const POSITION: Partial<UiVectorField> = {x: 1, y: 2, z: 3};

describe("UiVectorFieldSystem", () => {
    let world: World;
    let entityManager: EntityManager;

    function frame(...events: readonly InputEvent[]): string[] {
        return changesAfter(world, events);
    }

    function vectorField(fields: Partial<UiVectorField> = POSITION, ...extra: Component[]): Entity {
        const entity = entityManager.createEntity("position", [Object.assign(new UiVectorField(), fields), fixedWidth(FIELD_WIDTH), ...extra]);
        spawnRoot(entityManager, [entity]);
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return entity;
    }

    function state(field: Entity): UiVectorFieldState {
        return componentOf(entityManager, field, UiVectorFieldState);
    }

    function axisField(field: Entity, axis: number): Entity {
        return state(field).values[axis];
    }

    function axisLabel(field: Entity, axis: number): Entity {
        return state(field).labels[axis];
    }

    function shownParts(field: Entity): string[] {
        return componentOf(entityManager, field, Children).children.map(child => {
            const name = entityManager.nameOf(child);
            const textField = entityManager.getComponent<UiTextField>(child, UiTextField);
            return `${name} ${textField?.text ?? componentOf(entityManager, child, UiText).text}`;
        });
    }

    function values(field: Entity): number[] {
        const vector = componentOf(entityManager, field, UiVectorField);
        return [vector.x, vector.y, vector.z];
    }

    function centreX(entity: Entity): number {
        const rect = componentOf(entityManager, entity, UiRect);
        return rect.x + rect.width * HALF;
    }

    function retyped(text: string): string[] {
        return [...frame(...tapKey(Key.A, CTRL), ...typeText(text)), ...frame(...tapKey(Key.Enter))];
    }

    function scrubbedLabel(field: Entity, axis: number, steps: number): string[] {
        const x = centreX(axisLabel(field, axis));
        const changes = [...frame(pointerAt("pointerMove", x, ROW_Y), pointerAt("pointerDown", x, ROW_Y))];
        changes.push(...frame(pointerAt("pointerMove", x + steps * SCRUB_UNITS_PER_STEP + HALF, ROW_Y)));
        changes.push(...frame(pointerAt("pointerUp", x + steps * SCRUB_UNITS_PER_STEP + HALF, ROW_Y)));
        return changes;
    }

    beforeEach(() => {
        ({world, entityManager} = createUiTestWorld([...UI_INPUT_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS], SCREEN_WIDTH, SCREEN_HEIGHT));
    });

    test("a label and a number field per axis are spawned, show the vector's values and are laid out in a row in the frame the field first updates", () => {
        const position = entityManager.createEntity("position", [Object.assign(new UiVectorField(), POSITION), fixedWidth(FIELD_WIDTH)]);
        spawnRoot(entityManager, [position]);
        world.step();
        expect(shownParts(position)).toEqual(["position.xLabel X", "position.x 1.00", "position.yLabel Y", "position.y 2.00", "position.zLabel Z", "position.z 3.00"]);
        const rects = state(position).values.map(value => componentOf(entityManager, value, UiRect));
        expect(rects.every((rect, axis) => rect.width > 0 && (axis === X_AXIS || rect.x > rects[axis - 1].x))).toBe(true);
    });

    test("with a unit, each number field fits its text and its unit follows right after it, taking the rest of the axis's share", () => {
        const pivot = vectorField({axes: 2, x: 0.5, y: 0.25, unit: "%"});
        const rectOf = (entity: Entity): UiRect => componentOf(entityManager, entity, UiRect);
        const fits = state(pivot).values.map(value => rectOf(value).width === textFieldFitUnits(componentOf(entityManager, value, UiTextField).text, "", COLUMN_METRICS));
        const follows = state(pivot).units.map((unit, axis) => rectOf(unit).x === rectOf(axisField(pivot, axis)).x + rectOf(axisField(pivot, axis)).width);
        const lastUnit = rectOf(state(pivot).units[Y_AXIS]);
        expect([fits, follows, lastUnit.x + lastUnit.width]).toEqual([[true, true], [true, true], rectOf(pivot).x + FIELD_WIDTH]);
    });

    test("Enter in an axis writes that axis into the vector and emits one change targeting the vector field; keystrokes before it change nothing on the vector", () => {
        const position = vectorField();
        focusOn(world, axisField(position, Y_AXIS));
        expect(frame(...tapKey(Key.A, CTRL), ...typeText("7.5")).filter(change => change === "change position")).toEqual([]);
        expect(frame(...tapKey(Key.Enter))).toEqual(["change position.y", "change position"]);
        expect(values(position)).toEqual([1, 7.5, 3]);
        expect(retyped("7.5")).toEqual([]);
    });

    test("the vector's limits, step and decimals apply to every axis", () => {
        const position = vectorField({...POSITION, min: 0, max: 5, step: 0.5, decimals: 1});
        focusOn(world, axisField(position, Z_AXIS));
        expect(retyped("9.87")).toEqual(["change position.z", "change position"]);
        expect([values(position), shownParts(position)[5]]).toEqual([[1, 2, 5], "position.z 5.0"]);
        expect([frame(...tapKey(Key.Down)), values(position)]).toEqual([["change position.z", "change position"], [1, 2, 4.5]]);
    });

    test("an exact vector stores and shows the decimals typed into an axis", () => {
        const position = vectorField({...POSITION, exact: true});
        focusOn(world, axisField(position, Y_AXIS));
        expect([retyped("0.0625"), values(position), shownParts(position)[3]]).toEqual([["change position.y", "change position"], [1, 0.0625, 3], "position.y 0.0625"]);
        frame(...tapKey(Key.Up));
        expect(values(position)).toEqual([1, 0.1625, 3]);
    });

    test("dragging an axis label scrubs that axis by one step per unit, even while that axis's field is focused", () => {
        const position = vectorField();
        focusOn(world, axisField(position, Y_AXIS));
        const changes = scrubbedLabel(position, Y_AXIS, SCRUB_STEPS);
        expect(changes).toEqual(["change position"]);
        expect([values(position), shownParts(position)[3]]).toEqual([[1, 2.3, 3], "position.y 2.30"]);
    });

    test("Shift and Alt make dragging an axis label faster and finer", () => {
        const position = vectorField();
        const x = centreX(axisLabel(position, Y_AXIS));
        frame(pointerAt("pointerMove", x, ROW_Y), pointerAt("pointerDown", x, ROW_Y));
        frame({...pointerAt("pointerMove", x + SCRUB_UNITS_PER_STEP, ROW_Y), ...SHIFT});
        expect(values(position)[Y_AXIS]).toBe(3);
        frame({...pointerAt("pointerMove", x + SCRUB_STEPS * SCRUB_UNITS_PER_STEP, ROW_Y), ...ALT});
        expect(values(position)[Y_AXIS]).toBe(3.02);
    });

    test("an unfocused axis field still scrubs by dragging the field itself", () => {
        const position = vectorField();
        const x = centreX(axisField(position, X_AXIS)), scrubbedX = x + SCRUB_STEPS * SCRUB_UNITS_PER_STEP + HALF;
        frame(pointerAt("pointerMove", x, ROW_Y), pointerAt("pointerDown", x, ROW_Y));
        expect(frame(pointerAt("pointerMove", scrubbedX, ROW_Y))).toEqual(["change position.x", "change position"]);
        frame(pointerAt("pointerUp", scrubbedX, ROW_Y));
        expect(values(position)).toEqual([1.3, 2, 3]);
    });

    test("writing the vector from code updates the axis texts without a change event", () => {
        const position = vectorField();
        const vector = componentOf(entityManager, position, UiVectorField);
        vector.x = -4;
        vector.z = 12.345;
        expect(frame()).toEqual([]);
        expect(shownParts(position).filter((_, index) => index % 2 === 1)).toEqual(["position.x -4.00", "position.y 2.00", "position.z 12.35"]);
    });

    test("Tab moves through the axes in order", () => {
        const position = vectorField();
        focusOn(world, axisField(position, X_AXIS));
        const focus = world.resources.get(UiFocus);
        frame(...tapKey(Key.Tab));
        const afterOne = focus.focused;
        frame(...tapKey(Key.Tab));
        expect([afterOne, focus.focused]).toEqual([axisField(position, Y_AXIS), axisField(position, Z_AXIS)]);
    });

    test("a disabled vector field drops focus in that same frame and disables its axes and labels: no steps, no scrub, and its texts dim; enabling it again restores them", () => {
        const position = vectorField();
        focusOn(world, axisField(position, X_AXIS));
        componentOf(entityManager, position, UiInteractable).disabled = true;
        frame();
        const focusedBits = componentOf(entityManager, axisField(position, X_AXIS), UiState).bits & UI_STATE_FOCUSED;
        expect([world.resources.get(UiFocus).focused, focusedBits]).toEqual([NULL_ENTITY, NO_UI_STATE]);
        frame();
        const theme = builtInUiVectorFieldTheme();
        expect(state(position).values.every(value => componentOf(entityManager, value, UiInteractable).disabled)).toBe(true);
        expect(componentOf(entityManager, axisLabel(position, X_AXIS), UiText).foreground).toBe(theme.disabledColor);
        expect([...frame(...tapKey(Key.Up)), ...scrubbedLabel(position, Y_AXIS, SCRUB_STEPS)]).toEqual([]);
        componentOf(entityManager, position, UiInteractable).disabled = false;
        frame();
        expect([componentOf(entityManager, axisLabel(position, X_AXIS), UiText).foreground, scrubbedLabel(position, Y_AXIS, SCRUB_STEPS)]).toEqual([theme.xLabelColor, ["change position"]]);
    });

    test("changing the axis count or unit rebuilds the parts and keeps the values", () => {
        const position = vectorField();
        const old = axisField(position, X_AXIS);
        const vector = componentOf(entityManager, position, UiVectorField);
        vector.axes = 2;
        vector.unit = "m";
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
        expect([entityManager.exists(old), shownParts(position)]).toEqual([false, ["position.xLabel X", "position.x 1.00", "position.xUnit m", "position.yLabel Y", "position.y 2.00", "position.yUnit m"]]);
    });

    test("parts left over from a saved scene are replaced by freshly built ones", () => {
        const position = entityManager.createEntity("position", [Object.assign(new UiVectorField(), POSITION), fixedWidth(FIELD_WIDTH)]);
        const stale = Object.assign(new UiVectorFieldPart(), {field: position, axis: X_AXIS, role: UI_VECTOR_FIELD_PART_ROLES.label});
        const leftover = entityManager.createEntity("position.xLabel", [stale, Object.assign(new UiText(), {text: "X"}), new Parent(position)]);
        entityManager.addComponent(position, new Children(leftover));
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
        expect([entityManager.exists(leftover), shownParts(position)[0]]).toEqual([false, "position.xLabel X"]);
        expect(componentOf(entityManager, position, Children).children.length).toBe(state(position).labels.length * 2);
    });

    test("relabelling restyles the labels in place, and a UiVectorFieldTheme resource recolours them", () => {
        const position = vectorField();
        const label = axisLabel(position, X_AXIS);
        componentOf(entityManager, position, UiVectorField).labels = ["Pitch"];
        frame();
        world.resources.insert(Object.assign(new UiVectorFieldTheme(), {xLabelColor: TextColor.MAGENTA}));
        frame();
        expect([axisLabel(position, X_AXIS), componentOf(entityManager, label, UiText).text, componentOf(entityManager, label, UiText).foreground]).toEqual([label, "Pitch", TextColor.MAGENTA]);
    });
});
