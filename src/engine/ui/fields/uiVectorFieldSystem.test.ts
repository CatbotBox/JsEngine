import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Component, Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent, Modifiers} from "../../input/inputEvent";
import {Key, keyForCharacter} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {TextColor} from "../../rendering/textColor";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import {textFieldFitUnits} from "../text/textFieldGeometry";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiEvents} from "../input/uiEvents";
import {KEYBOARD_FOCUS, UiFocus} from "../input/uiFocus";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiNumberField} from "./uiNumberField";
import {NUMBER_FIELD_SHIFT_STEPS} from "./uiNumberFieldKeys";
import {UI_NUMBER_FIELD_SYSTEMS} from "./uiNumberFieldSystems";
import {SCRUB_UNITS_PER_STEP} from "./uiNumberFieldSystem";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {NO_UI_STATE, UI_STATE_FOCUSED, UiState} from "../node/uiState";
import {UiText} from "../node/uiText";
import {UiTextField} from "../textField/uiTextField";
import {roundToDecimals} from "./uiNumberValue";
import {DEFAULT_VECTOR_DECIMALS, DEFAULT_VECTOR_STEP, UiVectorField} from "./uiVectorField";
import {UI_VECTOR_FIELD_PART_ROLES, UiVectorFieldPart} from "./uiVectorFieldPart";
import {UI_VECTOR_FIELD_SYSTEMS} from "./uiVectorFieldSystems";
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
const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SHIFT: Modifiers = {...NO_MODIFIERS, shift: true};
const POSITION: Partial<UiVectorField> = {x: 1, y: 2, z: 3};

function component<T extends Component>(entityManager: EntityManager, entity: Entity, ctor: new () => T): T {
    const found = entityManager.getComponent<T>(entity, ctor);
    if (found === undefined) throw new Error(`entity ${entity} has no ${ctor.name}`);
    return found;
}

function key(pressed: Key, modifiers: Modifiers = NO_MODIFIERS): InputEvent[] {
    return [{type: "keyDown", key: pressed, repeat: false, ...modifiers}, {type: "keyUp", key: pressed, ...modifiers}];
}

function typing(text: string): InputEvent[] {
    const events: InputEvent[] = [];
    for (const character of text) {
        const typedKey = keyForCharacter(character);
        if (typedKey !== undefined) events.push({type: "keyDown", key: typedKey.key, repeat: false, ...NO_MODIFIERS, shift: typedKey.shift});
        events.push({type: "text", text: character});
    }
    return events;
}

function pointer(type: "pointerDown" | "pointerUp" | "pointerMove", x: number): InputEvent {
    if (type === "pointerMove") return {type, x, y: ROW_Y, ...NO_MODIFIERS};
    return {type, button: PointerButton.Left, x, y: ROW_Y, ...NO_MODIFIERS};
}

function fixedWidth(width: number): UiSize {
    const size = new UiSize();
    size.widthMode = "fixed";
    size.width = width;
    return size;
}

describe("UiVectorFieldSystem", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step();
        return world.resources.get(UiEvents).of("change").map(event => `change ${entityManager.nameOf(event.target)}`);
    }

    function vectorField(fields: Partial<UiVectorField> = POSITION, ...extra: Component[]): Entity {
        const entity = entityManager.createEntity("position", [Object.assign(new UiVectorField(), fields), fixedWidth(FIELD_WIDTH), ...extra]);
        const layout = new UiLayout();
        layout.align = "start";
        const root = entityManager.createEntity("root", [layout]);
        entityManager.addComponent(root, new Children(entity));
        entityManager.addComponent(entity, new Parent(root));
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
        return entity;
    }

    function state(field: Entity): UiVectorFieldState {
        return component(entityManager, field, UiVectorFieldState);
    }

    function axisField(field: Entity, axis: number): Entity {
        return state(field).values[axis];
    }

    function axisLabel(field: Entity, axis: number): Entity {
        return state(field).labels[axis];
    }

    function shownParts(field: Entity): string[] {
        return component(entityManager, field, Children).children.map(child => {
            const name = entityManager.nameOf(child);
            const textField = entityManager.getComponent<UiTextField>(child, UiTextField);
            return `${name} ${textField?.text ?? component(entityManager, child, UiText).text}`;
        });
    }

    function values(field: Entity): number[] {
        const vector = component(entityManager, field, UiVectorField);
        return [vector.x, vector.y, vector.z];
    }

    function centreX(entity: Entity): number {
        const rect = component(entityManager, entity, UiRect);
        return rect.x + rect.width * HALF;
    }

    function focused(entity: Entity): void {
        world.resources.getOrCreate(UiFocus).focus(entity, KEYBOARD_FOCUS);
        world.step();
    }

    function retyped(text: string): string[] {
        frame(...key(Key.A, CTRL), ...typing(text));
        return frame(...key(Key.Enter));
    }

    function scrubbedLabel(field: Entity, axis: number, steps: number): string[] {
        const x = centreX(axisLabel(field, axis));
        const changes = [...frame(pointer("pointerMove", x), pointer("pointerDown", x))];
        changes.push(...frame(pointer("pointerMove", x + steps * SCRUB_UNITS_PER_STEP + HALF)));
        changes.push(...frame(pointer("pointerUp", x + steps * SCRUB_UNITS_PER_STEP + HALF)));
        return changes;
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = component(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
    });

    test("spawns a label and a number field per axis, in a row in axis order, showing the vector's values", () => {
        const position = vectorField();
        expect(shownParts(position)).toEqual(["position.xLabel X", "position.x 1.00", "position.yLabel Y", "position.y 2.00", "position.zLabel Z", "position.z 3.00"]);
        expect(component(entityManager, position, UiLayout).direction).toBe("row");
        const lefts = state(position).values.map(value => component(entityManager, value, UiRect).x);
        expect(lefts.every((left, axis) => axis === X_AXIS || left > lefts[axis - 1])).toBe(true);
    });

    test("a new vector field's parts are spawned, ordered, show their values and are laid out in the frame the field first updates", () => {
        const position = entityManager.createEntity("position", [Object.assign(new UiVectorField(), POSITION), fixedWidth(FIELD_WIDTH)]);
        const root = entityManager.createEntity("root", [new UiLayout()]);
        entityManager.addComponent(root, new Children(position));
        entityManager.addComponent(position, new Parent(root));
        world.step();
        expect(shownParts(position)).toEqual(["position.xLabel X", "position.x 1.00", "position.yLabel Y", "position.y 2.00", "position.zLabel Z", "position.z 3.00"]);
        expect(state(position).values.every(value => component(entityManager, value, UiRect).width > 0)).toBe(true);
    });

    test("disabling a vector field drops focus from its focused axis and the axis's focus look in that same frame", () => {
        const position = vectorField();
        focused(axisField(position, X_AXIS));
        component(entityManager, position, UiInteractable).disabled = true;
        frame();
        const focusedBits = component(entityManager, axisField(position, X_AXIS), UiState).bits & UI_STATE_FOCUSED;
        expect([world.resources.get(UiFocus).focused, focusedBits]).toEqual([NULL_ENTITY, NO_UI_STATE]);
    });

    test("two axes with labels and a unit spawn a unit after each number field", () => {
        const pivot = vectorField({axes: 2, x: 0.5, y: 0.25, labels: ["U", "V"], unit: "%"});
        expect(shownParts(pivot)).toEqual(["position.xLabel U", "position.x 0.50", "position.xUnit %", "position.yLabel V", "position.y 0.25", "position.yUnit %"]);
    });

    test("with a unit, each number field fits its text and its unit follows right after it, taking the rest of the axis's share", () => {
        const pivot = vectorField({axes: 2, x: 0.5, y: 0.25, unit: "%"});
        const rectOf = (entity: Entity): UiRect => component(entityManager, entity, UiRect);
        const fits = state(pivot).values.map(value => rectOf(value).width === textFieldFitUnits(component(entityManager, value, UiTextField).text, "", COLUMN_METRICS));
        const follows = state(pivot).units.map((unit, axis) => rectOf(unit).x === rectOf(axisField(pivot, axis)).x + rectOf(axisField(pivot, axis)).width);
        const lastUnit = rectOf(state(pivot).units[Y_AXIS]);
        expect([fits, follows, lastUnit.x + lastUnit.width]).toEqual([[true, true], [true, true], rectOf(pivot).x + FIELD_WIDTH]);
    });

    test("Enter in an axis writes that axis into the vector and emits one change targeting the vector field; keystrokes before it change nothing on the vector", () => {
        const position = vectorField();
        focused(axisField(position, Y_AXIS));
        expect(frame(...key(Key.A, CTRL), ...typing("7.5")).filter(change => change === "change position")).toEqual([]);
        expect(frame(...key(Key.Enter))).toEqual(["change position.y", "change position"]);
        expect(values(position)).toEqual([1, 7.5, 3]);
        expect(retyped("7.5")).toEqual([]);
    });

    test("the vector's limits, step and decimals apply to every axis", () => {
        const position = vectorField({...POSITION, min: 0, max: 5, decimals: 1});
        focused(axisField(position, Z_AXIS));
        expect(retyped("9.87")).toEqual(["change position.z", "change position"]);
        expect([values(position), shownParts(position)[5]]).toEqual([[1, 2, 5], "position.z 5.0"]);
    });

    test("ArrowUp and ArrowDown step the focused axis, Shift ten steps, and the vector follows with one change each", () => {
        const position = vectorField();
        focused(axisField(position, X_AXIS));
        expect(frame(...key(Key.Up))).toEqual(["change position.x", "change position"]);
        frame(...key(Key.Down, SHIFT));
        expect(values(position)).toEqual([roundToDecimals(1 + DEFAULT_VECTOR_STEP - DEFAULT_VECTOR_STEP * NUMBER_FIELD_SHIFT_STEPS, DEFAULT_VECTOR_DECIMALS), 2, 3]);
        expect(shownParts(position)[1]).toBe("position.x 0.10");
    });

    test("dragging an axis label scrubs that axis by one step per unit, even while that axis's field is focused", () => {
        const position = vectorField();
        focused(axisField(position, Y_AXIS));
        const changes = scrubbedLabel(position, Y_AXIS, SCRUB_STEPS);
        expect(changes).toEqual(["change position"]);
        expect([values(position), shownParts(position)[3]]).toEqual([[1, 2.3, 3], "position.y 2.30"]);
    });

    test("a press on a label without a drag changes nothing", () => {
        const position = vectorField();
        const x = centreX(axisLabel(position, Z_AXIS));
        expect([...frame(pointer("pointerMove", x), pointer("pointerDown", x)), ...frame(pointer("pointerUp", x))]).toEqual([]);
        expect(values(position)).toEqual([1, 2, 3]);
    });

    test("an unfocused axis field still scrubs by dragging the field itself", () => {
        const position = vectorField();
        const x = centreX(axisField(position, X_AXIS)), scrubbedX = x + SCRUB_STEPS * SCRUB_UNITS_PER_STEP + HALF;
        frame(pointer("pointerMove", x), pointer("pointerDown", x));
        expect(frame(pointer("pointerMove", scrubbedX))).toEqual(["change position.x", "change position"]);
        frame(pointer("pointerUp", scrubbedX));
        expect(values(position)).toEqual([1.3, 2, 3]);
    });

    test("writing the vector from code updates the axis texts without a change event", () => {
        const position = vectorField();
        const vector = component(entityManager, position, UiVectorField);
        vector.x = -4;
        vector.z = 12.345;
        expect(frame()).toEqual([]);
        expect(shownParts(position).filter((_, index) => index % 2 === 1)).toEqual(["position.x -4.00", "position.y 2.00", "position.z 12.35"]);
    });

    test("Tab moves through the axes in order", () => {
        const position = vectorField();
        focused(axisField(position, X_AXIS));
        const focus = world.resources.get(UiFocus);
        frame(...key(Key.Tab));
        const afterOne = focus.focused;
        frame(...key(Key.Tab));
        expect([afterOne, focus.focused]).toEqual([axisField(position, Y_AXIS), axisField(position, Z_AXIS)]);
    });

    test("a disabled vector field disables its axes and labels: no focus, no steps, no scrub, and its texts dim; enabling it again restores them", () => {
        const position = vectorField();
        focused(axisField(position, X_AXIS));
        component(entityManager, position, UiInteractable).disabled = true;
        for (let step = 0; step < SETTLE_STEPS; step++) frame();
        const theme = builtInUiVectorFieldTheme();
        expect(state(position).values.every(value => component(entityManager, value, UiInteractable).disabled)).toBe(true);
        expect([world.resources.get(UiFocus).focused === axisField(position, X_AXIS), component(entityManager, axisLabel(position, X_AXIS), UiText).foreground]).toEqual([false, theme.disabledColor]);
        expect([...frame(...key(Key.Up)), ...scrubbedLabel(position, Y_AXIS, SCRUB_STEPS)]).toEqual([]);
        component(entityManager, position, UiInteractable).disabled = false;
        frame();
        expect([component(entityManager, axisLabel(position, X_AXIS), UiText).foreground, scrubbedLabel(position, Y_AXIS, SCRUB_STEPS)]).toEqual([theme.xLabelColor, ["change position"]]);
    });

    test("changing the axis count or unit rebuilds the parts and keeps the values", () => {
        const position = vectorField();
        const old = axisField(position, X_AXIS);
        const vector = component(entityManager, position, UiVectorField);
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
        expect(component(entityManager, position, Children).children.length).toBe(state(position).labels.length * 2);
    });

    test("relabelling restyles the labels in place, and a UiVectorFieldTheme resource recolours them", () => {
        const position = vectorField();
        const label = axisLabel(position, X_AXIS);
        component(entityManager, position, UiVectorField).labels = ["Pitch"];
        frame();
        world.resources.insert(Object.assign(new UiVectorFieldTheme(), {xLabelColor: TextColor.MAGENTA}));
        frame();
        expect([axisLabel(position, X_AXIS), component(entityManager, label, UiText).text, component(entityManager, label, UiText).foreground]).toEqual([label, "Pitch", TextColor.MAGENTA]);
    });

    test("the axis fields take their number from the vector, not their own defaults", () => {
        const position = vectorField({x: 1e6, y: -1e6, z: 0});
        const field = component(entityManager, axisField(position, X_AXIS), UiNumberField);
        expect([field.value, field.min, field.max, shownParts(position)[1]]).toEqual([1e6, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY, "position.x 1000000.00"]);
    });
});
