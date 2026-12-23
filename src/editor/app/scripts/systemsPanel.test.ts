import type {Entity} from "@jsengine/engine/core";
import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {Children} from "@jsengine/engine/translation";
import {listThemeOf, UiBox, UiLayout, UiListSelection, UiTooltip, UiTreeViewState} from "@jsengine/engine/ui";
import type {EditorEntitySystem, EditorSystemDetails, EditorSystemNode} from "../../editorProtocol";
import {ACCESS_NOT_RECORDED_TEXT, SELECT_ONE_ENTITY_TEXT} from "../../model/entitySystemsPanel";
import {NOTHING_RECORDED_TEXT, ORDER_BLIND_SPOTS_TEXT, RUNS_BEFORE_TEXT, UNSTATED_ORDER_SECTION_TITLE} from "../../model/systemInspectorSummary";
import {NO_SYSTEMS_TEXT, rerunLabelText, SYSTEMS_LOADING_TEXT, unorderedWarningText} from "../../model/systemTree";
import {CELLS_APP_LOOK} from "./cellsAppLook";
import {UNORDERED_MARKER_TEXT} from "./systemRowFill";
import {CELLS_SYSTEMS_LOOK} from "./systemsLook";
import {SystemsTestWorld} from "./systemsTestHarness";
import type {SystemsPanelName} from "./systemsTestHarness";

const RUNNING = {enabled: true, running: true, suspendedWhileEditing: false};
const PAUSED = {enabled: true, running: false, suspendedWhileEditing: true};
const NO_NAMES: readonly string[] = [];
const LONG_NAME_REPEATS = 9;
const NODES: readonly EditorSystemNode[] = [
    {name: "InputSystem", depth: 0, isGroup: false, ...RUNNING, averageMs: 0.5},
    {name: "TranslationSystemGroup", depth: 0, isGroup: true, ...RUNNING},
    {name: "MoveSystem", depth: 1, isGroup: false, ...PAUSED},
    {name: "PhysicsSystemGroup", depth: 0, isGroup: true, ...RUNNING},
    {name: "PhysicsStepSystem", depth: 1, isGroup: false, ...RUNNING},
    {name: "TranslationAgain", depth: 1, isGroup: false, ...RUNNING, rerunOf: "TranslationSystemGroup"},
];
const MOVE_DETAILS: EditorSystemDetails = {
    name: "MoveSystem", isGroup: false, ...PAUSED, groupPath: ["TranslationSystemGroup"], updateAfter: ["InputSystem"], updateBefore: NO_NAMES, updateLast: false, averageMs: 0.25,
    accessRecorded: false, orderChecked: false, unordered: [], queries: [{required: ["Velocity"], excluded: [], streams: [{write: ["LocalPosition"], read: [], optional: []}]}],
};
const ENTITY_SYSTEMS: readonly EditorEntitySystem[] = [
    {name: "MoveSystem", groupPath: ["TranslationSystemGroup"], ...PAUSED, accessRecorded: false, components: [{typeName: "LocalPosition", access: "write"}, {typeName: "Velocity", access: "read"}]},
    {name: "PhysicsStepSystem", groupPath: ["PhysicsSystemGroup"], ...RUNNING, accessRecorded: true, components: [{typeName: "Velocity", access: "write"}]},
];

const worlds: SystemsTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.dispose();
});

function missingTexts(systems: SystemsTestWorld, expected: readonly string[]): string[] {
    const shown = new Set(systems.shownTexts());
    return expected.filter(text => !shown.has(text));
}

async function opened(panelName: SystemsPanelName): Promise<SystemsTestWorld> {
    const systems = new SystemsTestWorld(new MemoryPlatform(), panelName);
    worlds.push(systems);
    systems.editorWorld.systems = NODES;
    systems.editorWorld.entitySystems = ENTITY_SYSTEMS;
    systems.editorWorld.systemDetails.set(MOVE_DETAILS.name, MOVE_DETAILS);
    await systems.open();
    await systems.settle();
    return systems;
}

describe("the editor app's System Hierarchy panel", () => {
    test("lists the update order as a tree with each system's state and average time, and mutes systems that do not run", async () => {
        const systems = await opened("systemsPanel");
        expect(systems.shown("systemsPlaceholder")).toBe(false);
        expect(systems.shownSystemRows().map(row => row.label.text)).toEqual(["InputSystem", "TranslationSystemGroup", "MoveSystem", "PhysicsSystemGroup", "PhysicsStepSystem", rerunLabelText("TranslationSystemGroup")]);
        const input = systems.rowLabeled("InputSystem"), move = systems.rowLabeled("MoveSystem");
        expect([input.state, input.timing, move.state, move.timing]).toEqual(["running", "0.50 ms", "paused while editing", "—"]);
        expect([move.label.foreground, systems.rowLabeled(rerunLabelText("TranslationSystemGroup")).label.foreground]).toEqual([CELLS_APP_LOOK.note, CELLS_SYSTEMS_LOOK.rerunColor]);
        expect(input.label.trailingColumns).toBeGreaterThan("running".length);
    });

    test("marks a system that shares component data without a stated order and names the other one in its tooltip, until the order is stated", async () => {
        const systems = await opened("systemsPanel"), unorderedWith = ["PhysicsStepSystem"];
        const input = systems.rowLabeled("InputSystem"), trailing = input.label.trailingColumns;
        expect([input.warning, systems.component(input.row, UiTooltip).text]).toEqual(["", ""]);
        systems.editorWorld.systems = NODES.map(node => node.name === "InputSystem" ? {...node, unorderedWith} : node);
        systems.workspace.systems.poll();
        await systems.settle();
        const marked = systems.rowLabeled("InputSystem");
        expect([marked.warning, systems.component(marked.row, UiTooltip).text]).toEqual([UNORDERED_MARKER_TEXT, unorderedWarningText({unorderedWith})!]);
        expect(marked.label.trailingColumns).toBeGreaterThan(trailing);
        expect(systems.shownSystemRows().filter(row => row.warning.length > 0).map(row => row.label.text)).toEqual(["InputSystem"]);
        systems.editorWorld.systems = NODES;
        systems.workspace.systems.poll();
        await systems.settle();
        const stated = systems.rowLabeled("InputSystem");
        expect([stated.warning, systems.component(stated.row, UiTooltip).text, stated.label.trailingColumns]).toEqual(["", "", trailing]);
    });

    test("says it is loading until the tree arrives and when the world has no systems", async () => {
        const systems = new SystemsTestWorld(new MemoryPlatform(), "systemsPanel");
        worlds.push(systems);
        await systems.settle();
        expect([systems.shown("systemsPlaceholder"), systems.text("systemsPlaceholder")]).toEqual([true, SYSTEMS_LOADING_TEXT]);
        await systems.open();
        await systems.settle();
        expect([systems.shown("systemsPlaceholder"), systems.text("systemsPlaceholder"), systems.shown("systemsTree")]).toEqual([true, NO_SYSTEMS_TEXT, false]);
    });

    test("a click selects the system in the workspace, and selecting one elsewhere selects and reveals its row", async () => {
        const systems = await opened("systemsPanel");
        await systems.click(systems.rowLabeled("PhysicsStepSystem").row);
        expect(systems.workspace.selectedSystem).toBe("PhysicsStepSystem");
        const tree = systems.entity("systemsTree");
        systems.component(tree, UiTreeViewState).toggled = new Set(["TranslationSystemGroup"]);
        await systems.settle();
        expect(systems.shownSystemRows().some(row => row.label.text === "MoveSystem")).toBe(false);
        systems.workspace.selectSystem("MoveSystem");
        await systems.settle();
        const rows = systems.shownSystemRows();
        expect(systems.component(tree, UiListSelection).selected.map(index => rows.find(row => row.index === index)?.label.text)).toEqual(["MoveSystem"]);
    });

    test("a double click on a rerun row selects the group it reruns", async () => {
        const systems = await opened("systemsPanel");
        const rerun = systems.rowLabeled(rerunLabelText("TranslationSystemGroup")).row;
        await systems.click(rerun);
        expect(systems.workspace.selectedSystem).toBe("TranslationAgain");
        await systems.click(rerun);
        await systems.settle();
        expect(systems.workspace.selectedSystem).toBe("TranslationSystemGroup");
    });
});

describe("the editor app's Entity Systems panel", () => {
    test("asks for one entity, then lists the systems matching it with their state, group and component access", async () => {
        const systems = await opened("entitySystemsPanel");
        expect([systems.shown("entitySystemsPlaceholder"), systems.text("entitySystemsPlaceholder")]).toEqual([true, SELECT_ONE_ENTITY_TEXT]);
        const player = systems.editorWorld.add("Player");
        systems.workspace.refresh.refreshAll();
        await systems.settle();
        systems.workspace.select([player]);
        await systems.settle();
        await systems.settle();
        expect([systems.shown("entitySystemsPlaceholder"), systems.shown("entitySystemsHeading"), systems.text("entitySystemsHeading")]).toEqual([false, true, "2 systems match Player"]);
        expect(missingTexts(systems, ["MoveSystem", "paused while editing", "TranslationSystemGroup", "LocalPosition", "Velocity", ACCESS_NOT_RECORDED_TEXT, "PhysicsStepSystem", "running"])).toEqual([]);
    });

    test("a click on an entry selects that system and highlights the entry", async () => {
        const systems = await opened("entitySystemsPanel");
        const player = systems.editorWorld.add("Player");
        systems.workspace.refresh.refreshAll();
        await systems.settle();
        systems.workspace.select([player]);
        await systems.settle();
        await systems.settle();
        const entry: Entity = systems.builtNamed("entitySystems.entry1");
        await systems.click(entry);
        expect(systems.workspace.selectedSystem).toBe("PhysicsStepSystem");
        await systems.settle();
        expect(systems.component(entry, UiBox).background).toBe(listThemeOf(systems.world).selectedRowBackground);
    });

    test("rebuilt entries keep the order the world listed the systems in", async () => {
        const systems = await opened("entitySystemsPanel");
        const player = systems.editorWorld.add("Player"), other = systems.editorWorld.add("Other");
        systems.workspace.refresh.refreshAll();
        await systems.settle();
        for (const shown of [player, other, player]) {
            systems.workspace.select([shown]);
            await systems.settle();
            await systems.settle();
        }
        const entryNames = systems.component(systems.entity("entitySystemsList"), Children).children.map(entry => systems.world.entityManager.nameOf(entry));
        expect(entryNames).toEqual(["entitySystems.entry0", "entitySystems.entry1"]);
    });
});

describe("the editor app's system Inspector", () => {
    test("replaces the entity Inspector while a system is selected and shows its summary, links and queries", async () => {
        const systems = await opened("inspectorPanel");
        expect([systems.shown("inspectorEntityParts"), systems.shown("systemInspector")]).toEqual([true, false]);
        systems.workspace.selectSystem("MoveSystem");
        await systems.settle();
        await systems.settle();
        expect([systems.shown("inspectorEntityParts"), systems.shown("systemInspector")]).toEqual([false, true]);
        const expected = ["MoveSystem", "System", "State", "paused while editing", "Average", "0.25 ms", "Group", "TranslationSystemGroup", "After", "InputSystem", "Before", "none", "Queries", "Query 1", "requires", "Velocity", "stream", "LocalPosition", NOTHING_RECORDED_TEXT];
        expect(missingTexts(systems, expected)).toEqual([]);
    });

    test("a system without a stated order shows the other system, which of the two runs first and the component data they share", async () => {
        const systems = await opened("inspectorPanel");
        systems.workspace.selectSystem("MoveSystem");
        await systems.settle();
        await systems.settle();
        expect(missingTexts(systems, [UNSTATED_ORDER_SECTION_TITLE])).toEqual([UNSTATED_ORDER_SECTION_TITLE]);
        const unordered = [{name: "PhysicsStepSystem", runsFirst: true, shared: [{typeName: "Friction", writes: false, otherWrites: true}]}];
        systems.editorWorld.systemDetails.set(MOVE_DETAILS.name, {...MOVE_DETAILS, unordered});
        systems.workspace.systems.poll();
        await systems.settle();
        await systems.settle();
        expect(missingTexts(systems, [UNSTATED_ORDER_SECTION_TITLE, "PhysicsStepSystem", RUNS_BEFORE_TEXT, "the other writes", "Friction", ORDER_BLIND_SPOTS_TEXT])).toEqual([]);
        const layoutOf = (name: string) => systems.component(systems.builtNamed(`systemInspector.${name}`), UiLayout).direction;
        expect(layoutOf("unordered0Use0")).toBe("row");
        const longName = "Friction".repeat(LONG_NAME_REPEATS);
        systems.editorWorld.systemDetails.set(MOVE_DETAILS.name, {...MOVE_DETAILS, unordered: [{...unordered[0], shared: [{typeName: longName, writes: false, otherWrites: true}]}]});
        systems.workspace.systems.poll();
        await systems.settle();
        await systems.settle();
        expect([layoutOf("unordered0Use0"), missingTexts(systems, [longName])]).toEqual(["column", []]);
        await systems.click(systems.builtNamed("systemInspector.unordered0Link"));
        expect(systems.workspace.selectedSystem).toBe("PhysicsStepSystem");
    });

    test("a link selects the linked system, and selecting an entity brings the entity Inspector back", async () => {
        const systems = await opened("inspectorPanel");
        systems.workspace.selectSystem("MoveSystem");
        await systems.settle();
        await systems.settle();
        await systems.click(systems.builtNamed("systemInspector.row3Links0Link0"));
        expect(systems.workspace.selectedSystem).toBe("InputSystem");
        const box = systems.editorWorld.add("Box");
        systems.workspace.refresh.refreshAll();
        await systems.settle();
        systems.workspace.select([box]);
        await systems.settle();
        expect([systems.workspace.selectedSystem, systems.shown("inspectorEntityParts"), systems.shown("systemInspector")]).toEqual([undefined, true, false]);
    });
});
