import {describe, expect, test} from "../../../engine/testing/harness";
import {blueprintJsonText} from "../../../engine/blueprints/blueprintFile";
import {NetworkRoles} from "../../../engine/core/networkRoles";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {BlueprintEditor} from "./blueprintEditor";
import {
    addListedName,
    componentRenameProblem,
    knownBlueprintNamesOf,
    nameListChoicesOf,
    removeListedName,
    renameComponent,
    setCategory,
    setIncludeDisabled,
    setPredicted,
    setRoles,
} from "./blueprintGraphSettingActions";
import {BLUEPRINT_ROLES, namesListedIn} from "./blueprintGraphSettingEdits";
import {nodesOf} from "./blueprintGraphJson";
import {GRAPH_PATH, interopState, interopText, reportFor, sampleState, TEST_COMPONENTS, TEST_SYSTEMS} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

async function opened(text?: string): Promise<BlueprintEditor> {
    const fixture = await blueprintFixture();
    if (text !== undefined) await fixture.files.write(GRAPH_PATH, text);
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    return editor;
}

describe("blueprint graph settings", () => {
    test("each setting edit is one labelled undo step, and undoing them all returns to the saved text", async () => {
        const editor = await opened(), saved = editor.text;
        expect([renameComponent(editor, " runner "), setCategory(editor, " Movement "), setIncludeDisabled(editor, true), setRoles(editor, "Server"), setPredicted(editor, true)]).toEqual([true, true, true, true, true]);
        expect([addListedName(editor, "requires", "LocalPosition"), addListedName(editor, "requires", "Health"), addListedName(editor, "requires", "Health")]).toEqual([true, true, false]);
        expect([addListedName(editor, "after", "MotionSystem"), addListedName(editor, "before", "SpawnerSystem"), removeListedName(editor, "requires", 0), removeListedName(editor, "after", 3)]).toEqual([true, true, true, false]);
        const document = editor.document!;
        expect([document.component, document.settings]).toEqual([
            {name: "Runner", category: "Movement", requires: ["Health"], includeDisabled: true},
            {after: ["MotionSystem"], before: ["SpawnerSystem"], roles: "Server", predicted: true},
        ]);
        expect(editor.undo.history.doneOldestFirst).toEqual([
            "Rename Component", "Set Category", "Set Includes Disabled Entities", "Set Roles", "Set Predicted", "Require Component", "Require Component", "Run After System", "Run Before System", "Stop Requiring Component",
        ]);
        while (editor.undo.canUndo) await editor.undo.undo();
        expect([editor.text, editor.dirty]).toEqual([saved, false]);
    });

    test("renaming the component renames the graph's own references to it", async () => {
        const editor = await opened(interopText());
        renameComponent(editor, "Runner");
        expect([editor.document?.nodes.find(node => node.id === "raise")?.values.event, editor.document?.component.name]).toEqual(["Runner.scored", "Runner"]);
    });

    test("renaming the component renames it inside the with and without lists of the graph's own query nodes", async () => {
        const state = interopState(), query = {id: "eachMover", type: "query.forEach", at: [0, 640], values: {with: ["Mover", "Velocity"], without: ["MoverStarted"]}};
        const editor = await opened(blueprintJsonText({...state, nodes: [...nodesOf(state), query]}));
        renameComponent(editor, "Runner");
        expect(editor.document?.nodes.find(node => node.id === "eachMover")?.values).toEqual({with: ["Runner", "Velocity"], without: ["RunnerStarted"]});
    });

    test("renaming the component renames it in the graph's own requires and its system in the graph's own after and before lists", async () => {
        const state = interopState(), component = state.component as SceneJsonObject, settings = state.settings as SceneJsonObject;
        const editor = await opened(blueprintJsonText({...state, component: {...component, requires: ["Mover", "Health"]}, settings: {...settings, after: ["MoverSystem"], before: ["InputSystem", "MoverSystem"]}}));
        renameComponent(editor, "Runner");
        const document = editor.document!;
        expect([document.component.requires, document.settings.after, document.settings.before]).toEqual([["Runner", "Health"], ["RunnerSystem"], ["InputSystem", "RunnerSystem"]]);
    });

    test("a new component name must be a capitalised identifier that no other known component or system has", () => {
        const known = knownBlueprintNamesOf(reportFor(sampleState()));
        expect([componentRenameProblem("runner", known), componentRenameProblem("Velocity", known), componentRenameProblem("Motion", known), componentRenameProblem("2fast", known)]).toEqual([
            undefined,
            "Velocity is already the name of a component, resource, system or blueprint",
            "MotionSystem is already the name of a component, resource, system or blueprint",
            "\"2fast\" must start with a letter and hold only letters, digits and underscores, such as EnemyChaser",
        ]);
        expect([knownBlueprintNamesOf(undefined).size, BLUEPRINT_ROLES]).toEqual([0, Object.keys(NetworkRoles)]);
    });

    test("the listed names of a graph read back as strings, and a graph without a component lists none", () => {
        const state = sampleState();
        expect([namesListedIn(state, "requires"), namesListedIn({...state, component: "broken"}, "requires")]).toEqual([[], []]);
    });

    test("the names a list offers leave out the listed ones, the graph's own component and system, and for a system the one already in the other order list", async () => {
        const editor = await opened();
        const report = {...editor.report!, components: [...TEST_COMPONENTS, "Mover"], systems: [...TEST_SYSTEMS, "MoverSystem"]};
        addListedName(editor, "requires", "Health");
        addListedName(editor, "after", "MotionSystem");
        const document = editor.document!;
        expect([nameListChoicesOf(document, "requires", report), nameListChoicesOf(document, "after", report), nameListChoicesOf(document, "before", report), nameListChoicesOf(document, "requires", undefined)])
            .toEqual([["LocalPosition", "Velocity"], ["SpawnerSystem"], ["SpawnerSystem"], []]);
    });
});
