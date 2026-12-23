import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {UiNumberField, UiRect, UiVectorField, UiVectorFieldState, vectorAxisBit} from "@jsengine/engine/ui";
import {quaternionOfEulerDegrees} from "../../model/fieldValueText";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, LINK, SPRITE, TRANSFORM} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const X_AXIS = 0;
const Y_AXIS = 1;
const FIRST_POINT = 0;
const PAST_THE_LIMIT_STEPS = 7;
const THREE_STEPS = 3;

describe("stepping and dragging a field of several selected entities", () => {
    let inspector: InspectorTestWorld;
    let first: Entity;
    let second: Entity;

    function valuesOf(typeName: string, key: string): unknown[] {
        return [first, second].map(entity => inspector.editorWorld.fieldOf(entity, typeName, key));
    }

    async function pressAt(entity: Entity): Promise<number> {
        const rect = inspector.component(entity, UiRect), x = rect.x + rect.width * HALF, y = rect.y;
        await inspector.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
        return x;
    }

    async function dragged(entity: Entity, ...steps: readonly number[]): Promise<unknown[][]> {
        const y = inspector.component(entity, UiRect).y, start = await pressAt(entity), seen: unknown[][] = [];
        for (const step of steps) {
            await inspector.frame({type: "pointerMove", x: start + step, y, ...NO_MODIFIERS});
            seen.push(valuesOf(SPRITE, "opacity"));
        }
        await inspector.frame({type: "pointerUp", button: PointerButton.Left, x: start + (steps.at(-1) ?? 0), y, ...NO_MODIFIERS});
        await inspector.settle();
        return seen;
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        first = addSampleEntity(inspector.editorWorld, "first", 1, 0.5);
        second = addSampleEntity(inspector.editorWorld, "second", Math.fround(4.1), 0.2);
        await inspector.open();
        await inspector.select(first, second);
    });

    afterEach(() => inspector.dispose());

    test("arrow steps move every number by the step and stay one undo step", async () => {
        const opacity = inspector.widget(SPRITE, "opacity");
        await inspector.focus(opacity);
        await inspector.press(Key.Up);
        await inspector.press(Key.Up);
        expect([valuesOf(SPRITE, "opacity"), inspector.component(opacity, UiNumberField).mixed]).toEqual([[0.7, 0.4], true]);
        await inspector.focus(inspector.widget(LABEL, "text"));
        await inspector.workspace.undoLast();
        expect([valuesOf(SPRITE, "opacity"), inspector.workspace.undo.canUndo]).toEqual([[0.5, 0.2], false]);
        await inspector.workspace.redoLast();
        expect(valuesOf(SPRITE, "opacity")).toEqual([0.7, 0.4]);
    });

    test("a drag past a limit and back gives every number its own distance again, in one undo step", async () => {
        expect(await dragged(inspector.widget(SPRITE, "opacity"), PAST_THE_LIMIT_STEPS, 10, 1)).toEqual([[1, 0.9], [1, 1], [0.6, 0.3]]);
        await inspector.workspace.undoLast();
        expect([valuesOf(SPRITE, "opacity"), inspector.workspace.undo.canUndo]).toEqual([[0.5, 0.2], false]);
    });

    test("Alt moves every number by a tenth of its step", async () => {
        const opacity = inspector.widget(SPRITE, "opacity"), y = inspector.component(opacity, UiRect).y, x = await pressAt(opacity);
        await inspector.frame({type: "pointerMove", x: x + THREE_STEPS, y, ...NO_MODIFIERS, alt: true});
        expect(valuesOf(SPRITE, "opacity")).toEqual([0.53, 0.23]);
        await inspector.frame({type: "pointerUp", button: PointerButton.Left, x: x + THREE_STEPS, y, ...NO_MODIFIERS});
    });

    test("a typed number still goes to every entity", async () => {
        await inspector.typeAndSubmit(inspector.widget(SPRITE, "opacity"), "0.75");
        expect(valuesOf(SPRITE, "opacity")).toEqual([0.75, 0.75]);
    });

    test("dragging a vector's axis label moves that axis of every entity and leaves the other axes", async () => {
        const vector = inspector.widget(TRANSFORM, "position");
        await dragged(inspector.component(vector, UiVectorFieldState).labels[X_AXIS], THREE_STEPS);
        expect(valuesOf(TRANSFORM, "position")).toEqual([[1.3, 2, 3], [4.4, 2, 3]]);
        expect(inspector.component(vector, UiVectorField).mixedAxes).toBe(vectorAxisBit(X_AXIS));
    });

    test("a rotation axis steps every entity's own angle", async () => {
        inspector.editorWorld.setFieldOf(first, TRANSFORM, "rotation", quaternionOfEulerDegrees([0, 10, 0]));
        inspector.editorWorld.setFieldOf(second, TRANSFORM, "rotation", quaternionOfEulerDegrees([0, 40, 0]));
        await inspector.refreshFromWorld();
        await inspector.focus(inspector.component(inspector.widget(TRANSFORM, "rotation"), UiVectorFieldState).values[Y_AXIS]);
        await inspector.press(Key.Down);
        const angles = valuesOf(TRANSFORM, "rotation") as number[][];
        [9, 39].forEach((degrees, index) => (quaternionOfEulerDegrees([0, degrees, 0]) as number[]).forEach((part, axis) => expect(angles[index][axis]).toBeCloseTo(part)));
    });

    test("a number inside a list steps in every entity, and one without a value keeps having none", async () => {
        const [plain, linked] = [[1, 5], [null, 5]].map((points, index) => inspector.editorWorld.addInspected(`linked${index}`, [{typeName: LINK, fields: {target: null, points}}]));
        await inspector.refreshFromWorld();
        await inspector.select(plain, linked);
        const isNumberField = (widget: Entity): boolean => inspector.world.entityManager.hasComponent(widget, UiNumberField);
        await inspector.focus(inspector.binding(LINK, "points").drawer.widgets.filter(isNumberField)[FIRST_POINT]);
        await inspector.press(Key.Up);
        expect([plain, linked].map(entity => inspector.editorWorld.fieldOf(entity, LINK, "points"))).toEqual([[1.1, 5], [null, 5]]);
    });
});
