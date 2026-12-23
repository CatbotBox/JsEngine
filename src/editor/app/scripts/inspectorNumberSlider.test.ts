import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {UiNumberField, UiRect, UiSlider} from "@jsengine/engine/ui";
import {schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const ENGINE = "Engine";
const ENGINE_SCHEMA = schema(ENGINE, [
    {key: "throttle", kind: "number", options: {min: 0, max: 1, step: 0.125, slider: true}},
    {key: "gears", kind: "integer", nullable: true, options: {min: 1, max: 6, slider: true}},
    {key: "speed", kind: "number", nullable: true, options: {min: 0, unit: "m/s"}},
    {key: "revs", kind: "number", options: {min: 0, slider: true}},
]);
const SLIDER_WIDGET = 1;
const RANGED_NONE_WIDGET = 2;
const UNRANGED_NONE_WIDGET = 1;

describe("the editor app's Inspector sliders and units", () => {
    let inspector: InspectorTestWorld;
    let engine: Entity;

    function fieldOf(key: string): unknown {
        return inspector.editorWorld.fieldOf(engine, ENGINE, key);
    }

    function shownValues(key: string): number[] {
        return [inspector.component(inspector.widget(ENGINE, key), UiNumberField).value, inspector.component(inspector.widget(ENGINE, key, SLIDER_WIDGET), UiSlider).value];
    }

    async function dragToEnds(slider: Entity): Promise<void> {
        const rect = inspector.component(slider, UiRect);
        const left = rect.x + 1, right = rect.x + rect.width, y = rect.y;
        await inspector.frame({type: "pointerMove", x: left, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x: left, y, ...NO_MODIFIERS});
        await inspector.frame({type: "pointerMove", x: right, y, ...NO_MODIFIERS});
        await inspector.frame({type: "pointerUp", button: PointerButton.Left, x: right, y, ...NO_MODIFIERS});
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(ENGINE_SCHEMA);
        engine = inspector.editorWorld.addInspected("engine", [{typeName: ENGINE, fields: {throttle: 0.5, gears: 4, speed: 12, revs: 900}}]);
        await inspector.open();
        await inspector.select(engine);
    });

    afterEach(() => inspector.dispose());

    test("a number with a range that asks for a slider has one beside its field, and one without a full range doesn't", () => {
        expect(shownValues("throttle")).toEqual([0.5, 0.5]);
        expect(shownValues("gears")).toEqual([4, 4]);
        expect(inspector.binding(ENGINE, "revs").drawer.widgets.length).toBe(1);
    });

    test("a slider drag writes the values it passes as one undo step that both widgets follow", async () => {
        await dragToEnds(inspector.widget(ENGINE, "throttle", SLIDER_WIDGET));
        expect([fieldOf("throttle"), ...shownValues("throttle")]).toEqual([1, 1, 1]);
        await inspector.workspace.undoLast();
        await inspector.settle();
        expect([fieldOf("throttle"), ...shownValues("throttle"), inspector.workspace.undo.canUndo]).toEqual([0.5, 0.5, 0.5, false]);
    });

    test("arrow keys on a slider take the field's exact step, and a typed number moves the slider", async () => {
        await inspector.focus(inspector.widget(ENGINE, "throttle", SLIDER_WIDGET));
        await inspector.press(Key.Right);
        expect([fieldOf("throttle"), ...shownValues("throttle")]).toEqual([0.625, 0.625, 0.625]);
        await inspector.typeAndSubmit(inspector.widget(ENGINE, "gears"), "2");
        expect([fieldOf("gears"), ...shownValues("gears")]).toEqual([2, 2, 2]);
    });

    test("a unit follows its number, and unit and slider leave with a number that is none", async () => {
        const shownTexts = (): string[] => inspector.shownTexts().filter(text => text === "m/s");
        const none = inspector.widget(ENGINE, "gears", RANGED_NONE_WIDGET);
        expect(shownTexts()).toEqual(["m/s"]);
        await inspector.click(none);
        expect([fieldOf("gears"), inspector.world.entityManager.isEnabled(inspector.widget(ENGINE, "gears", SLIDER_WIDGET))]).toEqual([null, false]);
        await inspector.click(inspector.widget(ENGINE, "speed", UNRANGED_NONE_WIDGET));
        expect([fieldOf("speed"), shownTexts()]).toEqual([null, []]);
    });
});
