import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {MIXED_VALUE_TEXT, UiFoldout, UiNumberField, UiText, UiTextField, UiToggle, UiVectorField, vectorAxisBit} from "@jsengine/engine/ui";
import {LOADING_TEXT, NO_SELECTION_TEXT} from "../../model/inspectorSelection";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, SPRITE, TRANSFORM} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const X_AXIS = 0;

describe("the editor app's Inspector panel", () => {
    let inspector: InspectorTestWorld;
    let first: Entity, second: Entity;

    function shownTypeNames(): string[] {
        return inspector.panel.foldouts.map(foldout => inspector.component(foldout, UiFoldout).label);
    }

    function text(name: string): string {
        return inspector.component(inspector.entity(name), UiText).text;
    }

    function shown(name: string): boolean {
        return inspector.world.entityManager.isEnabled(inspector.entity(name));
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        first = addSampleEntity(inspector.editorWorld, "first", 1, 0.5);
        second = addSampleEntity(inspector.editorWorld, "second", 4, 0.5);
        await inspector.open();
    });

    afterEach(() => inspector.dispose());

    test("with nothing selected it shows the placeholder; a selection shows its header and one foldout per component", async () => {
        expect([text("inspectorPlaceholder"), shown("inspectorPlaceholder"), shown("inspectorHeader")]).toEqual([NO_SELECTION_TEXT, true, false]);
        inspector.workspace.select([first]);
        inspector.world.step();
        expect(text("inspectorPlaceholder")).toBe(LOADING_TEXT);
        await inspector.select(first);
        expect([shown("inspectorPlaceholder"), shown("inspectorHeader"), text("inspectorHandle")]).toEqual([false, true, `#${first}`]);
        expect(inspector.component(inspector.entity("inspectorName"), UiTextField).text).toBe("first");
        expect(shownTypeNames()).toEqual([SPRITE, TRANSFORM, LABEL]);
    });

    test("two entities show differing values as mixed and one edit writes both in one undo step", async () => {
        await inspector.select(first, second);
        expect(inspector.component(inspector.entity("inspectorHandle"), UiText).text).toBe("2 selected");
        expect(inspector.component(inspector.entity("inspectorName"), UiTextField).placeholder).toBe(MIXED_VALUE_TEXT);
        expect(inspector.component(inspector.widget(SPRITE, "opacity"), UiNumberField).mixed).toBe(false);
        expect(inspector.component(inspector.widget(TRANSFORM, "position"), UiVectorField).mixedAxes).toBe(vectorAxisBit(X_AXIS));
        await inspector.typeAndSubmit(inspector.widget(SPRITE, "opacity"), "0.75");
        expect([inspector.editorWorld.fieldOf(first, SPRITE, "opacity"), inspector.editorWorld.fieldOf(second, SPRITE, "opacity")]).toEqual([0.75, 0.75]);
        await inspector.workspace.undoLast();
        expect([inspector.editorWorld.fieldOf(first, SPRITE, "opacity"), inspector.editorWorld.fieldOf(second, SPRITE, "opacity"), inspector.workspace.undo.canUndo]).toEqual([0.5, 0.5, false]);
    });

    test("a component only some selected entities have is not shown", async () => {
        const plain = inspector.editorWorld.addInspected("plain", [{typeName: SPRITE, fields: {enabled: true, opacity: 1, layer: 0, tint: "#ffffff", flip: true, blend: "normal"}}]);
        await inspector.refreshFromWorld();
        await inspector.select(first, plain);
        expect(shownTypeNames()).toEqual([SPRITE]);
        expect(inspector.component(inspector.widget(SPRITE, "flip"), UiToggle).mixed).toBe(true);
    });

    test("world changes refresh the fields, except a focused one, which shows the world's value once it loses focus", async () => {
        await inspector.select(first);
        const layer = inspector.widget(SPRITE, "layer");
        inspector.editorWorld.setFieldOf(first, SPRITE, "opacity", 0.9);
        inspector.editorWorld.setFieldOf(first, SPRITE, "layer", 5);
        await inspector.focus(layer);
        await inspector.refreshFromWorld();
        expect([inspector.component(inspector.widget(SPRITE, "opacity"), UiNumberField).value, inspector.component(layer, UiNumberField).value]).toEqual([0.9, 2]);
        await inspector.focus(inspector.entity("inspectorName"));
        expect(inspector.component(layer, UiNumberField).value).toBe(5);
    });

    test("the entity header renames and disables the selection, each undoable", async () => {
        await inspector.select(first);
        await inspector.typeAndSubmit(inspector.entity("inspectorName"), "hero");
        expect([inspector.editorWorld.nameOf(first), inspector.workspace.undo.undoLabel]).toEqual(["hero", "Rename"]);
        await inspector.click(inspector.entity("inspectorEnabled"));
        expect(inspector.editorWorld.isEnabled(first)).toBe(false);
        await inspector.workspace.undoLast();
        expect(inspector.editorWorld.isEnabled(first)).toBe(true);
    });
});
