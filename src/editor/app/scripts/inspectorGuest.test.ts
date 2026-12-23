import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UiFoldout, UiInteractable, UiNumberField, UiText, UiTextField, UiTooltip} from "@jsengine/engine/ui";
import {CollabRole} from "../../project/collabProtocol";
import {addSampleEntity, INSPECTED_SCHEMAS, SPRITE} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const OPACITY = 0.5;

describe("a read-only guest's Inspector in the editor app", () => {
    let inspector: InspectorTestWorld;
    let first: Entity;

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS);
        first = addSampleEntity(inspector.editorWorld, "first", 1, OPACITY);
        await inspector.open({role: CollabRole.Guest});
        await inspector.select(first);
    });

    afterEach(() => inspector.dispose());

    test("shows every field's value as text, with no editable widget, component toggle or live menu", () => {
        const opacity = inspector.widget(SPRITE, "opacity");
        expect([inspector.world.entityManager.hasComponent(opacity, UiNumberField), inspector.component(opacity, UiText).text]).toEqual([false, String(OPACITY)]);
        const foldout = inspector.panel.foldouts.find(candidate => inspector.component(candidate, UiFoldout).label === SPRITE)!;
        const trailing = inspector.component(inspector.component(foldout, UiFoldout).trailing, Children).children;
        const menu = trailing[trailing.length - 1];
        expect([inspector.component(menu, UiInteractable).disabled, inspector.panel.menuButtons.has(menu)]).toEqual([true, false]);
    });

    test("a field's label tells its full name and nothing about dragging", () => {
        const [label] = [...inspector.panel.fieldLabels].find(([, field]) => field.typeName === SPRITE && field.key === "opacity")!;
        expect(inspector.component(label, UiTooltip).text).toBe("opacity");
    });

    test("the name field and enabled toggle are disabled, so a typed name changes nothing", async () => {
        expect([inspector.component(inspector.entity("inspectorName"), UiInteractable).disabled, inspector.component(inspector.entity("inspectorEnabled"), UiInteractable).disabled]).toEqual([true, true]);
        await inspector.typeAndSubmit(inspector.entity("inspectorName"), "hero");
        await inspector.click(inspector.entity("inspectorEnabled"));
        expect([inspector.editorWorld.nameOf(first), inspector.editorWorld.isEnabled(first), inspector.component(inspector.entity("inspectorName"), UiTextField).text]).toEqual(["first", true, "first"]);
    });
});
