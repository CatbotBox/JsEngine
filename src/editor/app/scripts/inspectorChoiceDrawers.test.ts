import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {UiColorField, UiDropdown, UiText, UiTextField, UiToggle} from "@jsengine/engine/ui";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, LINK, SPRITE} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const RED = 0xFF0000;

describe("the editor app's Inspector choice, colour and text drawers", () => {
    let inspector: InspectorTestWorld;
    let sample: Entity;

    function fieldOf(typeName: string, key: string): unknown {
        return inspector.editorWorld.fieldOf(sample, typeName, key);
    }

    async function changeWidget(typeName: string, key: string, change: () => void, index?: number): Promise<void> {
        const widget = inspector.widget(typeName, key, index);
        change();
        await inspector.binding(typeName, key).edited(widget, "change");
        await inspector.settle();
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        sample = addSampleEntity(inspector.editorWorld, "sample", 1, 0.5);
        await inspector.open();
        await inspector.select(sample);
    });

    afterEach(() => inspector.dispose());

    test("toggle, dropdown and colour changes write the new value", async () => {
        await changeWidget(SPRITE, "flip", () => inspector.component(inspector.widget(SPRITE, "flip"), UiToggle).on = true);
        await changeWidget(SPRITE, "blend", () => inspector.component(inspector.widget(SPRITE, "blend"), UiDropdown).selected = 2);
        await changeWidget(SPRITE, "tint", () => inspector.component(inspector.widget(SPRITE, "tint"), UiColorField).value = RED);
        expect([fieldOf(SPRITE, "flip"), fieldOf(SPRITE, "blend"), fieldOf(SPRITE, "tint")]).toEqual([true, "multiply", "#ff0000"]);
    });

    test("a submitted string and a text colour change write their parsed values; invalid text is reported and reverted", async () => {
        await inspector.typeAndSubmit(inspector.widget(LABEL, "text"), "bye");
        expect(fieldOf(LABEL, "text")).toBe("bye");
        await changeWidget(LABEL, "color", () => inspector.component(inspector.widget(LABEL, "color", 0), UiDropdown).selected = 2);
        expect(fieldOf(LABEL, "color")).toBe("#ffffff");
        await inspector.typeAndSubmit(inspector.widget(LABEL, "color", 1), "#12");
        expect(fieldOf(LABEL, "color")).toBe("#ffffff");
        expect(inspector.workspace.consoleLog.entries.some(entry => entry.level === "warn" && entry.text.startsWith("Label.color:"))).toBe(true);
        expect(inspector.component(inspector.widget(LABEL, "color", 1), UiTextField).text).toBe("#ffffff");
    });

    test("entity and list fields show as read-only text lines", async () => {
        const target = inspector.editorWorld.addInspected("target", []);
        const linked = inspector.editorWorld.addInspected("linked", [{typeName: LINK, fields: {target, points: [1, 2, 3]}}]);
        await inspector.refreshFromWorld();
        await inspector.select(linked);
        expect(inspector.component(inspector.widget(LINK, "target"), UiText).text).toBe("target");
        expect(inspector.component(inspector.widget(LINK, "points"), UiText).text).toBe("3 items");
    });
});
