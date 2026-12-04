import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Children, Parent} from "@jsengine/engine/translation";
import {UiNumberField, UiText, UiToggle} from "@jsengine/engine/ui";
import {POSITIVE_INFINITY_WIRE} from "../../model/fieldValueText";
import {NULL_NUMBER_PLACEHOLDER, UNCAPPED_PLACEHOLDER} from "../../model/numberFieldFlags";
import {FIELD_SCHEMAS, LIMITS} from "./inspectorFieldFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const NUMBER_WIDGET = 0;
const FLAG_WIDGET = 1;
const CHECKED = true;
const UNCHECKED = false;

describe("the editor app's Inspector None and Uncapped number toggles", () => {
    let inspector: InspectorTestWorld;
    let limits: Entity;

    function fieldOf(key: string): unknown {
        return inspector.editorWorld.fieldOf(limits, LIMITS, key);
    }

    function shown(entity: Entity): boolean {
        return inspector.world.entityManager.isEnabled(entity);
    }

    function shownRowTexts(key: string): string[] {
        const label = [...inspector.panel.fieldLabels].find(([, marked]) => marked.typeName === LIMITS && marked.key === key)?.[0];
        if (label === undefined) throw new Error(`no ${key} row`);
        const row = inspector.component(label, Parent).entity;
        return inspector.component(row, Children).children.filter(shown).flatMap(child => {
            const text = inspector.world.entityManager.getComponent<UiText>(child, UiText);
            return text === undefined || inspector.world.entityManager.hasComponent(child, UiToggle) ? [] : [text.text];
        });
    }

    async function toggle(key: string, on: boolean): Promise<void> {
        const flag = inspector.widget(LIMITS, key, FLAG_WIDGET);
        inspector.component(flag, UiToggle).on = on;
        await inspector.binding(LIMITS, key).edited(flag, "change");
        await inspector.settle();
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...FIELD_SCHEMAS);
        limits = inspector.editorWorld.addInspected("limits", [{typeName: LIMITS, fields: {cap: null, max: 12}}]);
        await inspector.open();
        await inspector.select(limits);
    });

    afterEach(() => inspector.dispose());

    test("a null number shows None checked and a placeholder instead of the number field", () => {
        expect(inspector.component(inspector.widget(LIMITS, "cap", FLAG_WIDGET), UiToggle).on).toBe(true);
        expect([shown(inspector.widget(LIMITS, "cap", NUMBER_WIDGET)), shown(inspector.widget(LIMITS, "max", NUMBER_WIDGET))]).toEqual([false, true]);
        expect(shownRowTexts("cap")).toEqual(["cap", NULL_NUMBER_PLACEHOLDER]);
        expect(inspector.component(inspector.widget(LIMITS, "max", FLAG_WIDGET), UiToggle).on).toBe(false);
    });

    test("unchecking None writes the fallback number and checking Uncapped writes Infinity, each its own undo step", async () => {
        await toggle("cap", UNCHECKED);
        expect(fieldOf("cap")).toBe(0);
        expect(shown(inspector.widget(LIMITS, "cap", NUMBER_WIDGET))).toBe(true);
        await toggle("max", CHECKED);
        expect(fieldOf("max")).toBe(POSITIVE_INFINITY_WIRE);
        expect([shown(inspector.widget(LIMITS, "max", NUMBER_WIDGET)), shownRowTexts("max")]).toEqual([false, ["max", UNCAPPED_PLACEHOLDER]]);
        await toggle("max", UNCHECKED);
        expect([fieldOf("max"), inspector.component(inspector.widget(LIMITS, "max", NUMBER_WIDGET), UiNumberField).value]).toEqual([12, 12]);
        await inspector.workspace.undoLast();
        await inspector.workspace.undoLast();
        await inspector.workspace.undoLast();
        expect([fieldOf("cap"), fieldOf("max"), inspector.workspace.undo.canUndo]).toEqual([null, 12, false]);
    });
});
