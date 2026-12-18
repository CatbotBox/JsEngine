import {describe, expect, test} from "../../../engine/testing/harness";
import {PointerButton} from "../../../engine/input/pointerButton";
import {BlueprintCanvasController} from "./blueprintCanvasController";
import {BlueprintEditor} from "./blueprintEditor";
import {addFunction, addParameter, removeFunction, renameFunction, renameParameter, setFunctionExported} from "./blueprintFunctionActions";
import {functionNamed, functionParameterList} from "./blueprintFunctionEdits";
import {addNodes, setLiteral} from "./blueprintGraphActions";
import {linksOf, nodeIdOf, nodesOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {graphPaletteOf} from "./blueprintGraphPalette";
import {addPaletteNode} from "./blueprintPaletteDrop";
import type {BlueprintPinTarget} from "./blueprintPinRules";
import {nodeSelection} from "./blueprintSelection";
import {deleteSelection} from "./blueprintSelectionActions";
import {EVENT_GRAPH} from "./blueprintShownGraph";
import {GRAPH_PATH, interopState, interopText, TEST_FUNCTION, TEST_PALETTE, TEST_PINS} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";
import {BlueprintView} from "./blueprintView";
import {evenZoom, UNZOOMED} from "./blueprintZoom";

const EVENT_NODES = nodesOf(interopState()).map(nodeIdOf);
const BODY_NODES = ["addEntry", "double", "added"];
const PLAIN = {command: false, shift: false, alt: false};
const CALL_TITLE = {x: 540, y: 6};
const QUICK_MS = 100;
const SLOW_MS = 1000;
const PRINT_IN: BlueprintPinTarget = {end: {nodeId: "print", pin: "in"}, pin: {name: "in", direction: "in", type: "exec"}};
const ADD_VALUE: BlueprintPinTarget = {end: {nodeId: "add", pin: "value"}, pin: {name: "value", direction: "out", type: "number"}};
const DOUBLE_VALUE: BlueprintPinTarget = {end: {nodeId: "double", pin: "value"}, pin: {name: "value", direction: "out", type: "number"}};
const CALL_ENTRY = {title: "Call addPoints", category: "Functions", type: "function.call", values: {function: TEST_FUNCTION}, pins: TEST_PINS["function.call"]};

function ids(state: BlueprintState | undefined): readonly string[] {
    return state === undefined ? [] : nodesOf(state).map(nodeIdOf);
}

function bodyIds(editor: BlueprintEditor, name: string = TEST_FUNCTION): readonly string[] {
    const body = editor.fileState === undefined ? undefined : functionNamed(editor.fileState, name);
    return body === undefined ? [] : ids(body);
}

async function interopFixture() {
    const fixture = await blueprintFixture();
    await fixture.files.write(GRAPH_PATH, interopText());
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    await editor.whenSettled();
    return {...fixture, editor};
}

describe("the shown blueprint graph", () => {
    test("a shown function takes the graph's edits in its own nodes, and undo and redo show the graph each edit was made in", async () => {
        const {editor} = await interopFixture();
        editor.showGraph(TEST_FUNCTION);
        expect([editor.graph, ids(editor.state), editor.layout?.nodes.map(node => node.id)]).toEqual([TEST_FUNCTION, BODY_NODES, BODY_NODES]);
        const [id] = addNodes(editor, [{type: "math.round", at: [0, 0], values: {}}]);
        setLiteral(editor, "double", "b", 5);
        expect([id, bodyIds(editor), ids(editor.fileState), nodeValuesOf(nodesOf(editor.state!)[1])]).toEqual(["round1", [...BODY_NODES, "round1"], EVENT_NODES, {b: 5}]);
        editor.showGraph(EVENT_GRAPH);
        await editor.undo.undo();
        await editor.undo.undo();
        expect([editor.graph, ids(editor.state), editor.selection.nodes]).toEqual([TEST_FUNCTION, BODY_NODES, []]);
        editor.showGraph(EVENT_GRAPH);
        await editor.undo.redo();
        expect([editor.graph, bodyIds(editor)]).toEqual([TEST_FUNCTION, [...BODY_NODES, "round1"]]);
        editor.select(nodeSelection(["round1", "callAdd"]));
        expect(editor.selection.nodes).toEqual(["round1"]);
        deleteSelection(editor);
        expect([bodyIds(editor), ids(editor.fileState)]).toEqual([BODY_NODES, EVENT_NODES]);
    });

    test("showing a graph clears the selection, an unknown name shows the event graph, and removing the shown function shows the event graph until undone", async () => {
        const {editor} = await interopFixture();
        editor.select(nodeSelection(["tick"]));
        editor.showGraph(TEST_FUNCTION);
        expect(editor.selection.nodes).toEqual([]);
        editor.showGraph("missing");
        expect(editor.graph).toBe(EVENT_GRAPH);
        editor.showGraph(TEST_FUNCTION);
        removeFunction(editor, TEST_FUNCTION);
        expect([editor.graph, ids(editor.state), editor.fileState?.functions]).toEqual([EVENT_GRAPH, EVENT_NODES, []]);
        await editor.undo.undo();
        expect([editor.graph, ids(editor.state)]).toEqual([TEST_FUNCTION, BODY_NODES]);
    });

    test("an added function is shown with its entry and return nodes, keeps being shown when renamed, and saves with the file", async () => {
        const {editor, files} = await interopFixture();
        const name = addFunction(editor);
        expect([name, editor.graph, ids(editor.state), linksOf(editor.state!)]).toEqual(["function1", "function1", ["entry1", "return1"], [["entry1.then", "return1.in"]]]);
        renameFunction(editor, "function1", "bonus");
        const exported = functionNamed(editor.fileState!, "bonus")?.exported !== true;
        setFunctionExported(editor, "bonus", exported);
        addParameter(editor, functionParameterList("bonus", "inputs"), "amount", "number");
        expect([editor.graph, functionNamed(editor.fileState!, "bonus")]).toEqual(["bonus", {
            name: "bonus", exported: true, inputs: [{name: "amount", type: "number"}], outputs: [],
            nodes: [{id: "entry1", type: "function.entry", at: [0, 0], values: {}}, {id: "return1", type: "function.return", at: [320, 0], values: {}}],
            links: [["entry1.then", "return1.in"]],
        }]);
        await editor.save();
        expect((await files.readText(GRAPH_PATH)).includes("\"name\": \"bonus\"")).toBe(true);
        for (let undone = 0; undone < 4; undone++) await editor.undo.undo();
        expect([editor.graph, editor.fileState?.functions]).toEqual([EVENT_GRAPH, interopState().functions]);
    });

    test("renaming a function input from the event graph renames the call's pin there and keeps the event graph shown", async () => {
        const {editor} = await interopFixture();
        renameParameter(editor, functionParameterList(TEST_FUNCTION, "inputs"), "points", "score");
        expect([editor.graph, nodeValuesOf(nodesOf(editor.state!).find(node => node.id === "callAdd")!)]).toEqual([EVENT_GRAPH, {function: TEST_FUNCTION, score: 3}]);
    });

    test("a double-click on a call node opens its function, and two slow clicks do not", async () => {
        const {editor} = await interopFixture();
        const clock = {nowMs: 0};
        const canvas = new BlueprintCanvasController(editor, new BlueprintView({x: 1, y: 1}), {
            reach: {pin: 6, wire: 4}, clickSlop: 3, zoomSteps: [UNZOOMED], shownZoom: evenZoom, viewSize: () => ({width: 800, height: 600}), nowMs: () => clock.nowMs, openPalette: () => undefined,
        });
        const click = (): void => {
            canvas.pointerDown(CALL_TITLE, PointerButton.Left, PLAIN);
            canvas.pointerUp(CALL_TITLE);
        };
        click();
        clock.nowMs += SLOW_MS;
        click();
        expect([editor.graph, editor.selection.nodes]).toEqual([EVENT_GRAPH, ["callAdd"]]);
        clock.nowMs += QUICK_MS;
        click();
        expect([editor.graph, editor.selection.nodes]).toEqual([TEST_FUNCTION, []]);
    });

    test("the palette offers a custom event in the event graph only, and dropped event and call nodes connect to the wire's pin", async () => {
        const {editor, scheduler} = await interopFixture();
        const palette = graphPaletteOf(editor);
        expect([palette.length, palette[0].title, palette[0].values]).toEqual([TEST_PALETTE.length + 1, "Custom Event", {event: "event1", parameters: []}]);
        const event = addPaletteNode(editor, palette[0], {x: 0, y: 700}, PRINT_IN);
        const call = addPaletteNode(editor, CALL_ENTRY, {x: 400, y: 700}, ADD_VALUE);
        scheduler.runAll();
        await editor.whenSettled();
        expect(linksOf(editor.state!).slice(-2)).toEqual([[`${event}.then`, "print.in"], ["add.value", `${call}.points`]]);
        editor.showGraph(TEST_FUNCTION);
        expect(graphPaletteOf(editor).map(entry => entry.title)).toEqual([...TEST_PALETTE.map(entry => entry.title), "Return"]);
    });

    test("a shown function's palette offers a return, and a function entry only while the function has none, with pins from the function's signature", async () => {
        const {editor, scheduler} = await interopFixture();
        editor.showGraph(TEST_FUNCTION);
        const returnEntry = graphPaletteOf(editor).find(entry => entry.title === "Return")!;
        expect(returnEntry).toEqual({title: "Return", category: "Functions", type: "function.return", values: {}, pins: [
            {name: "in", direction: "in", type: "exec"}, {name: "total", direction: "in", type: "number"},
        ]});
        const added = addPaletteNode(editor, returnEntry, {x: 600, y: 800}, DOUBLE_VALUE);
        scheduler.runAll();
        await editor.whenSettled();
        expect(linksOf(editor.state!).at(-1)).toEqual(["double.value", `${added}.total`]);
        editor.select(nodeSelection(["addEntry"]));
        deleteSelection(editor);
        const palette = graphPaletteOf(editor);
        expect(palette.map(entry => entry.title).slice(-2)).toEqual(["Function Entry", "Return"]);
        const entry = addPaletteNode(editor, palette.at(-2)!, {x: 0, y: 800}, undefined);
        expect([typeof entry, nodesOf(editor.state!).filter(node => node.type === "function.entry").length, graphPaletteOf(editor).some(each => each.title === "Function Entry")])
            .toEqual(["string", 1, false]);
        expect(palette.at(-2)!.pins).toEqual([{name: "then", direction: "out", type: "exec"}, {name: "points", direction: "out", type: "number"}]);
    });
});
