import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import type {Entity} from "@jsengine/engine/core";
import {UiFoldout, UiFoldoutState, UiInteractable, UiTextField, UiToggle, UiTooltip} from "@jsengine/engine/ui";
import {FIELD_SCHEMAS, WAYPOINTS} from "./inspectorFieldFixtures";
import {NUMBER_DRAG_HINT} from "./inspectorFoldoutParts";
import {InspectorTestWorld} from "./inspectorTestHarness";

const STOPS = [{label: "a", wait: 1}, {label: "b", wait: 2}];
const HOME = {x: 3};

describe("the editor app's Inspector list and struct drawers", () => {
    let inspector: InspectorTestWorld;
    let path: Entity;

    function fieldOf(key: string): unknown {
        return inspector.editorWorld.fieldOf(path, WAYPOINTS, key);
    }

    function widgetNamed(key: string, name: string): Entity {
        const found = inspector.binding(WAYPOINTS, key).drawer.widgets.find(widget => inspector.world.entityManager.nameOf(widget) === name);
        if (found === undefined) throw new Error(`the ${key} drawer has no widget named ${name}`);
        return found;
    }

    function foldoutAt(foldoutPath: string): Entity {
        const found = [...inspector.panel.nestedFoldouts].find(([, shownPath]) => shownPath === foldoutPath);
        if (found === undefined) throw new Error(`no foldout for ${foldoutPath}`);
        return found[0];
    }

    async function clicked(key: string, name: string): Promise<void> {
        await inspector.binding(WAYPOINTS, key).edited(widgetNamed(key, name), "click");
        await inspector.refreshFromWorld();
    }

    beforeEach(async () => {
        inspector = new InspectorTestWorld(new MemoryPlatform());
        inspector.editorWorld.schemas.push(...FIELD_SCHEMAS);
        path = inspector.editorWorld.addInspected("path", [{typeName: WAYPOINTS, fields: {stops: STOPS, home: HOME}}]);
        await inspector.open();
        await inspector.select(path);
    });

    afterEach(() => inspector.dispose());

    test("a list shows its item count and a row per item; + appends the element default in one undo step and the rows follow", async () => {
        expect(inspector.component(foldoutAt("Waypoints.stops"), UiFoldout).label).toBe("2 items");
        expect(inspector.component(widgetNamed("stops", "Waypoints.stops[0]/up"), UiInteractable).disabled).toBe(true);
        await inspector.click(widgetNamed("stops", "Waypoints.stops/add"));
        expect([fieldOf("stops"), inspector.workspace.undo.undoLabel]).toEqual([[...STOPS, {label: "", wait: 0}], "Edit Waypoints.stops"]);
        await inspector.refreshFromWorld();
        expect(inspector.component(foldoutAt("Waypoints.stops"), UiFoldout).label).toBe("3 items");
        expect(inspector.world.entityManager.exists(widgetNamed("stops", "Waypoints.stops[2]/remove"))).toBe(true);
        await inspector.workspace.undoLast();
        expect(fieldOf("stops")).toEqual(STOPS);
    });

    test("v moves an item down and × removes one, each its own undo step", async () => {
        await clicked("stops", "Waypoints.stops[0]/down");
        expect(fieldOf("stops")).toEqual([STOPS[1], STOPS[0]]);
        await clicked("stops", "Waypoints.stops[1]/remove");
        expect(fieldOf("stops")).toEqual([STOPS[1]]);
        await inspector.workspace.undoLast();
        await inspector.workspace.undoLast();
        expect([fieldOf("stops"), inspector.workspace.undo.canUndo]).toEqual([STOPS, false]);
    });

    test("editing a member of an item's struct writes only that member of that item", async () => {
        const label = widgetNamed("stops", "Waypoints.stops[1].label/string");
        inspector.component(label, UiTextField).text = "c";
        await inspector.binding(WAYPOINTS, "stops").edited(label, "submit");
        expect(fieldOf("stops")).toEqual([STOPS[0], {label: "c", wait: 2}]);
    });

    test("a label tells the whole path of its field, and for a number that it can be dragged", () => {
        const tooltipOf = (name: string): string => inspector.component(inspector.entityNamed(name), UiTooltip).text;
        expect([tooltipOf("Waypoints.stops[1].label/label"), tooltipOf("Waypoints.stops[1].wait/label")]).toEqual(["stops[1].label", `stops[1].wait\n${NUMBER_DRAG_HINT}`]);
    });

    test("an item's struct starts closed, and a nested foldout opened by the user stays open when the inspector rebuilds", async () => {
        const item = foldoutAt("Waypoints.stops[0]");
        expect([inspector.component(item, UiFoldout).open, inspector.component(foldoutAt("Waypoints.home"), UiFoldout).open]).toEqual([false, true]);
        await inspector.click(inspector.component(item, UiFoldoutState).header);
        await clicked("stops", "Waypoints.stops/add");
        expect([foldoutAt("Waypoints.stops[0]") !== item, inspector.component(foldoutAt("Waypoints.stops[0]"), UiFoldout).open]).toEqual([true, true]);
    });

    test("a nullable struct's None toggle writes null, then its present default, and its member rows follow", async () => {
        inspector.component(widgetNamed("home", "Waypoints.home/none"), UiToggle).on = true;
        await inspector.binding(WAYPOINTS, "home").edited(widgetNamed("home", "Waypoints.home/none"), "change");
        await inspector.refreshFromWorld();
        expect([fieldOf("home"), inspector.binding(WAYPOINTS, "home").drawer.widgets.length]).toEqual([null, 1]);
        inspector.component(widgetNamed("home", "Waypoints.home/none"), UiToggle).on = false;
        await inspector.binding(WAYPOINTS, "home").edited(widgetNamed("home", "Waypoints.home/none"), "change");
        await inspector.refreshFromWorld();
        expect([fieldOf("home"), inspector.binding(WAYPOINTS, "home").drawer.widgets.length]).toEqual([{x: 0}, 2]);
    });
});
