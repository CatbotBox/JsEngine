import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintEditor} from "./blueprintEditor";
import {addNodes} from "./blueprintGraphActions";
import {nodeSelection} from "./blueprintSelection";
import {GRAPH_PATH} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

describe("blueprint graph editing", () => {
    test("undoing an added node drops it from the selection, and every change tells the listeners until they unsubscribe", async () => {
        const fixture = await blueprintFixture();
        const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
        await editor.load();
        let changes = 0;
        const stop = editor.onChange(() => changes++);
        const [id] = addNodes(editor, [{type: "math.add", at: [0, 0], values: {}}]);
        editor.select(nodeSelection(["tick", id, "missing"]));
        expect(editor.selection.nodes).toEqual(["tick", id]);
        await editor.undo.undo();
        expect([editor.selection.nodes, changes > 0]).toEqual([["tick"], true]);
        stop();
        const seen = changes;
        await editor.undo.redo();
        expect(changes).toBe(seen);
    });

    test("each edit asks for a report through the scheduler after a delay, and a disposed graph takes no edits", async () => {
        const fixture = await blueprintFixture();
        const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
        await editor.load();
        await editor.whenSettled();
        addNodes(editor, [{type: "math.add", at: [0, 0], values: {}}]);
        expect([fixture.scheduler.pending, editor.reportWaiting]).toEqual([1, true]);
        fixture.scheduler.runAll();
        await editor.whenSettled();
        expect([editor.report?.nodes.length, editor.layout?.byId.get("add1")?.reported, editor.reportWaiting]).toEqual([5, true, false]);
        editor.dispose();
        expect([addNodes(editor, [{type: "math.add", at: [0, 0], values: {}}]), fixture.scheduler.pending]).toEqual([[], 0]);
    });
});
