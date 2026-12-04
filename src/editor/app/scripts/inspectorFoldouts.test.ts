import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {UiFoldout, UiFoldoutState, UiToggle} from "@jsengine/engine/ui";
import type {UiMenuItem} from "@jsengine/engine/ui";
import {CLOSED_FOLDOUTS_STORAGE_KEY, closedFoldoutsText} from "../../model/closedFoldouts";
import {editorAppStorageOf} from "./editorAppStorage";
import {addSampleEntity, INSPECTED_SCHEMAS, LABEL, SPRITE, TRANSFORM} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const SEPARATOR_LABEL = "-";

describe("the editor app's Inspector component foldouts", () => {
    let inspector: InspectorTestWorld;
    let sample: Entity, other: Entity;

    function foldoutOf(typeName: string): Entity {
        const found = [...inspector.panel.foldoutTypes].find(([, shownTypeName]) => shownTypeName === typeName);
        if (found === undefined) throw new Error(`no ${typeName} foldout`);
        return found[0];
    }

    function menuButtonOf(typeName: string): Entity {
        const found = [...inspector.panel.menuButtons].find(([, shownTypeName]) => shownTypeName === typeName);
        if (found === undefined) throw new Error(`no ${typeName} menu button`);
        return found[0];
    }

    function menuLabels(): string[] {
        const items: readonly UiMenuItem[] = inspector.panel.menu?.items ?? [];
        return items.map(item => item.kind === "separator" ? SEPARATOR_LABEL : item.disabled === true ? `(${item.label})` : item.label);
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        sample = addSampleEntity(inspector.editorWorld, "sample", 1, 0.5);
        other = addSampleEntity(inspector.editorWorld, "other", 2, 0.5);
        await inspector.open();
        await inspector.select(sample);
    });

    afterEach(() => inspector.dispose());

    test("the … button opens the component menu, and choosing Remove Component removes it in one undo step", async () => {
        await inspector.click(menuButtonOf(TRANSFORM));
        expect(menuLabels()).toEqual(["Reset", "Remove Component", SEPARATOR_LABEL, "Copy Component Values", "(Paste Component Values)"]);
        await inspector.press(Key.Down);
        await inspector.press(Key.Down);
        await inspector.press(Key.Enter);
        expect(inspector.editorWorld.hasComponentOf(sample, TRANSFORM)).toBe(false);
        await inspector.refreshFromWorld();
        expect([...inspector.panel.foldoutTypes.values()]).toEqual([SPRITE, LABEL]);
        await inspector.workspace.undoLast();
        expect(inspector.editorWorld.hasComponentOf(sample, TRANSFORM)).toBe(true);
    });

    test("copied component values paste onto another entity through the menu", async () => {
        inspector.editorWorld.setFieldOf(sample, LABEL, "text", "copied");
        await inspector.refreshFromWorld();
        await inspector.click(menuButtonOf(LABEL));
        inspector.panel.menu!.run(inspector.panel.menu!.items.find(item => item.label === "Copy Component Values")!.id);
        await inspector.select(other);
        await inspector.click(menuButtonOf(LABEL));
        expect(menuLabels().includes("Paste Component Values")).toBe(true);
        inspector.panel.menu!.run(inspector.panel.menu!.items.find(item => item.label === "Paste Component Values")!.id);
        await inspector.settle();
        expect(inspector.editorWorld.fieldOf(other, LABEL, "text")).toBe("copied");
    });

    test("a component with an enabled field gets its toggle in the header instead of a row", async () => {
        const toggle = inspector.widget(SPRITE, "enabled");
        expect(inspector.component(foldoutOf(SPRITE), UiFoldoutState).header).not.toBe(toggle);
        expect(inspector.component(toggle, UiToggle).on).toBe(true);
        await inspector.click(toggle);
        expect(inspector.editorWorld.fieldOf(sample, SPRITE, "enabled")).toBe(false);
        expect(inspector.workspace.undo.undoLabel).toBe("Edit Sprite.enabled");
    });

    test("a closed foldout stays closed when the selection changes", async () => {
        await inspector.click(inspector.component(foldoutOf(LABEL), UiFoldoutState).header);
        expect(inspector.component(foldoutOf(LABEL), UiFoldout).open).toBe(false);
        await inspector.select(other);
        expect([inspector.component(foldoutOf(LABEL), UiFoldout).open, inspector.component(foldoutOf(SPRITE), UiFoldout).open]).toEqual([false, true]);
    });

    test("closed foldouts are kept in the editor storage, and a stored one starts closed", async () => {
        await inspector.click(inspector.component(foldoutOf(LABEL), UiFoldoutState).header);
        expect(editorAppStorageOf(inspector.world).read(CLOSED_FOLDOUTS_STORAGE_KEY)).toBe(closedFoldoutsText(new Set([LABEL])));
        const next = new InspectorTestWorld(new MemoryPlatform());
        try {
            editorAppStorageOf(next.world).write(CLOSED_FOLDOUTS_STORAGE_KEY, closedFoldoutsText(new Set([SPRITE])));
            next.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
            const shown = addSampleEntity(next.editorWorld, "shown", 1, 0.5);
            await next.open();
            await next.select(shown);
            const sprite = [...next.panel.foldoutTypes].find(([, typeName]) => typeName === SPRITE)![0];
            expect(next.component(sprite, UiFoldout).open).toBe(false);
        } finally {
            next.dispose();
        }
    });
});
