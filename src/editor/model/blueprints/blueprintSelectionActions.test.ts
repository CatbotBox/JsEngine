import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintEditor} from "./blueprintEditor";
import {linksOf} from "./blueprintGraphJson";
import {nodeSelection} from "./blueprintSelection";
import {copySelection, DUPLICATE_LABEL, duplicateSelection, hasSelection, PASTE_LABEL, pasteText, selectAll} from "./blueprintSelectionActions";
import {GRAPH_PATH} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

async function opened(): Promise<BlueprintEditor> {
    const fixture = await blueprintFixture();
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    return editor;
}

describe("blueprint selection actions", () => {
    test("Select All selects every node, and copying it gives text that pastes as new nodes at a point", async () => {
        const editor = await opened();
        expect(hasSelection(editor)).toBe(false);
        selectAll(editor);
        expect(editor.selection.nodes).toEqual(["tick", "print", "add", "amount"]);
        const text = copySelection(editor)!;
        expect(pasteText(editor, text, {x: 0, y: 1000})).toBe(true);
        expect([editor.selection.nodes, editor.undo.undoLabel, editor.document?.nodes.at(-1)?.at]).toEqual([["tick1", "print1", "add1", "get1"], PASTE_LABEL, [0, 1320]]);
        expect(linksOf(editor.state!).slice(2)).toEqual([["tick1.then", "print1.in"], ["add1.value", "print1.value"]]);
    });

    test("Duplicate pastes a copy beside the selection in one undo step, and text that is no clipboard pastes nothing", async () => {
        const editor = await opened();
        editor.select(nodeSelection(["add"]));
        expect(duplicateSelection(editor)).toBe(true);
        expect([editor.selection.nodes, editor.document?.nodes.at(-1)?.at, editor.undo.undoLabel, editor.undo.depth]).toEqual([["add1"], [40, 200], DUPLICATE_LABEL, 1]);
        expect(pasteText(editor, "hello", undefined)).toBe(false);
        await editor.undo.undo();
        expect(editor.document?.nodes.length).toBe(4);
    });
});
