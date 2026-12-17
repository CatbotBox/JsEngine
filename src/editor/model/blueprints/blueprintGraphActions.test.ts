import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintEditor} from "./blueprintEditor";
import {
    addNodes,
    addVariable,
    connect,
    disconnect,
    removeVariable,
    renameVariable,
    retypeVariable,
    setLiteral,
    setSetting,
    setVariableDefault,
} from "./blueprintGraphActions";
import {linksOf, variablesOf} from "./blueprintGraphJson";
import {GRAPH_PATH, sampleText} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

async function opened(): Promise<BlueprintEditor> {
    const fixture = await blueprintFixture();
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    return editor;
}

describe("blueprint graph actions", () => {
    test("each action is one labelled undo step, and undoing them all returns to the saved text", async () => {
        const editor = await opened();
        expect(addNodes(editor, [{type: "debug.print", at: [480, 0], values: {}}])).toEqual(["print1"]);
        expect(editor.selection.nodes).toEqual(["print1"]);
        connect(editor, {from: {nodeId: "print", pin: "then"}, to: {nodeId: "print1", pin: "in"}, kind: "exec"});
        disconnect(editor, ["tick.then", "print.in"]);
        setLiteral(editor, "print1", "value", "hello");
        setSetting(editor, "amount", "variable", "speed");
        addVariable(editor, "speed", "integer");
        setVariableDefault(editor, "speed", 4);
        retypeVariable(editor, "speed", "number");
        renameVariable(editor, "speed", "pace");
        removeVariable(editor, "amount");
        expect(editor.undo.history.doneOldestFirst).toEqual([
            "Add Nodes", "Connect", "Disconnect", "Set Value", "Set Setting", "Add Variable", "Set Variable Default", "Change Variable Type", "Rename Variable", "Remove Variable",
        ]);
        expect([variablesOf(editor.state!), editor.document?.nodes[3].values, linksOf(editor.state!)]).toEqual([
            [{name: "pace", type: "number", default: 4}],
            {variable: "pace"},
            [["add.value", "print.value"], ["print.then", "print1.in"]],
        ]);
        while (editor.undo.canUndo) await editor.undo.undo();
        expect([editor.text, editor.dirty]).toEqual([sampleText(), false]);
    });

    test("actions that would change nothing add no step", async () => {
        const editor = await opened();
        expect([addNodes(editor, []), addVariable(editor, "amount", "number"), renameVariable(editor, "missing", "x"), setVariableDefault(editor, "amount", "text")]).toEqual([[], false, false, false]);
        expect(editor.undo.depth).toBe(0);
    });
});
