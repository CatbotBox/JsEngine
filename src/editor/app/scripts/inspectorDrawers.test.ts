import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {UiColorField, UiDropdown, UiNumberField, UiTextField, UiToggle, UiVectorField, UiVectorFieldState} from "@jsengine/engine/ui";
import {quaternionOfEulerDegrees} from "../../model/fieldValueText";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, SPRITE, TRANSFORM} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const X_AXIS = 0;
const Z_AXIS = 2;

describe("the editor app's Inspector drawers", () => {
    let inspector: InspectorTestWorld;
    let sample: Entity;

    function fieldOf(typeName: string, key: string): unknown {
        return inspector.editorWorld.fieldOf(sample, typeName, key);
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        sample = addSampleEntity(inspector.editorWorld, "sample", 1, 0.5);
        await inspector.open();
        await inspector.select(sample);
    });

    afterEach(() => inspector.dispose());

    test("each field kind shows the entity's value", () => {
        const number = inspector.component(inspector.widget(SPRITE, "opacity"), UiNumberField);
        expect([number.value, number.mixed, number.min, number.max]).toEqual([0.5, false, 0, 1]);
        expect(inspector.component(inspector.widget(SPRITE, "layer"), UiNumberField).value).toBe(2);
        expect(inspector.component(inspector.widget(SPRITE, "tint"), UiColorField).value).toBe(0xFF8800);
        expect(inspector.component(inspector.widget(SPRITE, "flip"), UiToggle).on).toBe(false);
        expect(inspector.component(inspector.widget(SPRITE, "blend"), UiDropdown).selected).toBe(1);
        const position = inspector.component(inspector.widget(TRANSFORM, "position"), UiVectorField);
        expect([position.axes, position.x, position.y, position.z]).toEqual([3, 1, 2, 3]);
        expect(inspector.component(inspector.widget(TRANSFORM, "pivot"), UiVectorField).axes).toBe(2);
        const rotation = inspector.component(inspector.widget(TRANSFORM, "rotation"), UiVectorField);
        expect([rotation.x, rotation.y, Math.round(rotation.z), rotation.unit]).toEqual([0, 0, 90, "°"]);
        expect(inspector.component(inspector.widget(LABEL, "text"), UiTextField).text).toBe("hello");
        expect(inspector.component(inspector.widget(LABEL, "color", 0), UiDropdown).selected).toBe(1);
        expect(inspector.component(inspector.widget(LABEL, "color", 1), UiTextField).text).toBe("7");
    });

    test("a number typed and submitted is written through the workspace as one undoable field edit", async () => {
        await inspector.typeAndSubmit(inspector.widget(SPRITE, "opacity"), "0.25");
        expect(fieldOf(SPRITE, "opacity")).toBe(0.25);
        expect(inspector.workspace.undo.undoLabel).toBe("Edit Sprite.opacity");
        await inspector.workspace.undoLast();
        expect(fieldOf(SPRITE, "opacity")).toBe(0.5);
    });

    test("arrow steps while a number field keeps focus join one undo step, which ends when focus leaves", async () => {
        const opacity = inspector.widget(SPRITE, "opacity");
        await inspector.focus(opacity);
        await inspector.press(Key.Up);
        await inspector.press(Key.Up);
        expect(fieldOf(SPRITE, "opacity")).toBe(0.7);
        await inspector.focus(inspector.widget(LABEL, "text"));
        await inspector.focus(opacity);
        await inspector.press(Key.Down);
        expect(fieldOf(SPRITE, "opacity")).toBe(0.6);
        await inspector.workspace.undoLast();
        expect(fieldOf(SPRITE, "opacity")).toBe(0.7);
        await inspector.workspace.undoLast();
        expect([fieldOf(SPRITE, "opacity"), inspector.workspace.undo.canUndo]).toEqual([0.5, false]);
    });

    test("a vector axis typed and submitted changes that axis only", async () => {
        const vector = inspector.widget(TRANSFORM, "position");
        await inspector.typeAndSubmit(inspector.component(vector, UiVectorFieldState).values[Z_AXIS], "9");
        expect(fieldOf(TRANSFORM, "position")).toEqual([1, 2, 9]);
        expect(inspector.workspace.undo.undoLabel).toBe("Edit Transform.position");
    });

    test("a rotation axis typed in degrees writes the quaternion of the Euler angles", async () => {
        const rotation = inspector.widget(TRANSFORM, "rotation");
        await inspector.typeAndSubmit(inspector.component(rotation, UiVectorFieldState).values[X_AXIS], "30");
        expect(fieldOf(TRANSFORM, "rotation")).toEqual(quaternionOfEulerDegrees([30, 0, 90]));
        expect(inspector.component(rotation, UiVectorField).x).toBe(30);
    });
});
