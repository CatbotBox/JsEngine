import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key} from "@jsengine/engine/input";
import {NO_PICKER_GROUP, UiPicker, UiPickerState} from "@jsengine/engine/ui";
import {ENGINE_COMPONENT_CATEGORIES} from "@jsengine/engine/scene";
import {SEARCH_COMPONENTS_PLACEHOLDER} from "./addComponentSteps";
import {FIELD_SCHEMAS} from "./inspectorFieldFixtures";
import {addSampleEntity, INSPECTED_SCHEMAS, schema} from "./inspectorFixtures";
import {InspectorTestWorld} from "./inspectorTestHarness";

const FOLLOWER = "Follower";
const HIDDEN = {...schema("SceneMember", []), category: ENGINE_COMPONENT_CATEGORIES.scene};

describe("the editor app's Inspector Add Component picker", () => {
    let inspector: InspectorTestWorld;
    let first: Entity, second: Entity;

    function button(): Entity {
        return inspector.entity("inspectorAddComponent");
    }

    function offered(): string[] {
        return inspector.component(button(), UiPicker).items.map(item => item.group === NO_PICKER_GROUP ? `${item.label} ${item.detail}` : `${item.group}: ${item.label}`);
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...INSPECTED_SCHEMAS, ...FIELD_SCHEMAS, schema(FOLLOWER, [{key: "leader", kind: "entity", nullable: false}]), HIDDEN);
        first = addSampleEntity(inspector.editorWorld, "first", 1, 0.5);
        second = addSampleEntity(inspector.editorWorld, "second", 2, 0.5);
        await inspector.open();
    });

    afterEach(() => inspector.dispose());

    test("it shows with an inspected entity and offers, grouped by category, the addable components not every selected entity has", async () => {
        expect(inspector.world.entityManager.isEnabled(button())).toBe(false);
        await inspector.select(first, second);
        expect(inspector.world.entityManager.isEnabled(button())).toBe(true);
        await inspector.click(button());
        await inspector.settle();
        expect(offered()).toEqual(["Game: Art", "Game: Follower", "Game: Limits", "Game: Link", "Game: Waypoints"]);
        await inspector.press(Key.Escape);
    });

    test("choosing a component adds it to every selected entity in one undo step", async () => {
        await inspector.select(first, second);
        await inspector.pickFrom(button(), "link");
        expect([inspector.editorWorld.hasComponentOf(first, "Link"), inspector.editorWorld.hasComponentOf(second, "Link"), inspector.workspace.undo.undoLabel]).toEqual([true, true, "Add Link"]);
        await inspector.workspace.undoLast();
        expect([inspector.editorWorld.hasComponentOf(first, "Link"), inspector.editorWorld.hasComponentOf(second, "Link")]).toEqual([false, false]);
    });

    test("a component with a required entity field asks for that entity among the other entities, then adds it with it", async () => {
        await inspector.select(first);
        await inspector.pickFrom(button(), "follower");
        const state = inspector.component(button(), UiPickerState);
        expect([state.popup !== NULL_ENTITY, inspector.component(button(), UiPicker).placeholder, offered()]).toEqual([true, `${FOLLOWER}.leader`, [`second #${second}`]]);
        await inspector.frame({type: "text", text: "sec"});
        await inspector.press(Key.Enter);
        await inspector.settle();
        expect([inspector.editorWorld.fieldOf(first, FOLLOWER, "leader"), inspector.component(button(), UiPicker).placeholder]).toEqual([second, SEARCH_COMPONENTS_PLACEHOLDER]);
        expect(inspector.workspace.undo.undoLabel).toBe(`Add ${FOLLOWER}`);
    });
});
