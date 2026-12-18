import {describe, expect, test} from "../../../engine/testing/harness";
import {blueprintJsonText} from "../../../engine/blueprints/blueprintFile";
import {FILE_CONFLICT_TITLE} from "../fileConflicts";
import {BlueprintEditor} from "./blueprintEditor";
import {addNodes, connect, setLiteral} from "./blueprintGraphActions";
import {nodeIdsOf, withNodes} from "./blueprintGraphJson";
import {withNodePositions} from "./blueprintNodeEdits";
import {GRAPH_PATH, sampleState, sampleText} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";
import type {BlueprintFixture} from "./blueprintTestHarness";

const MOVE_KEY = "test.move";

async function opened(): Promise<BlueprintFixture & {readonly editor: BlueprintEditor}> {
    const fixture = await blueprintFixture();
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    return {...fixture, editor};
}

function textWithPrintAt(x: number): string {
    return blueprintJsonText(withNodePositions(sampleState(), new Map([["print", [x, 0]]])));
}

describe("an open blueprint", () => {
    test("loads the file's JSON as its state, unknown keys included, and asks for a report of its text right away", async () => {
        const {editor} = await opened();
        expect([editor.state?.editorNote, editor.document?.nodes.length, editor.dirty, editor.problem]).toEqual(["kept", 4, false, undefined]);
        await editor.whenSettled();
        expect(editor.report?.nodes.map(node => node.id)).toEqual(["tick", "print", "add", "amount"]);
    });

    test("edits are undo steps; undoing back to the saved graph makes it clean again, and redo makes it dirty", async () => {
        const {editor} = await opened();
        expect(setLiteral(editor, "add", "b", 3)).toBe(true);
        addNodes(editor, [{type: "math.add", at: [10.4, 20.6], values: {}}]);
        expect([editor.dirty, editor.undo.depth, [...nodeIdsOf(editor.state!)].includes("add1")]).toEqual([true, 2, true]);
        await editor.undo.undo();
        await editor.undo.undo();
        expect([editor.dirty, editor.text]).toEqual([false, sampleText()]);
        await editor.undo.redo();
        expect([editor.dirty, editor.undo.undoLabel]).toEqual([true, "Set Value"]);
    });

    test("edits that change nothing or break the file's form add no undo step", async () => {
        const {editor, notices} = await opened();
        expect(setLiteral(editor, "add", "a", 2)).toBe(false);
        expect(editor.apply("Break", state => withNodes(state, [{id: "a.b", type: "x"}]))).toBe(false);
        expect([editor.undo.depth, notices.some(notice => notice.startsWith("warn: Break was not applied"))]).toEqual([0, true]);
    });

    test("a coalesced gesture is one undo step whose undo returns to where it started", async () => {
        const {editor} = await opened();
        for (const x of [250, 260, 270]) editor.apply("Move Nodes", state => withNodePositions(state, new Map([["print", [x, 0]]])), MOVE_KEY);
        editor.endGesture(MOVE_KEY);
        expect([editor.undo.depth, editor.document?.nodes[1].at]).toEqual([1, [270, 0]]);
        await editor.undo.undo();
        expect(editor.document?.nodes[1].at).toEqual([240, 0]);
    });

    test("saving writes the save form and leaves the undo history; the file's own change event changes nothing", async () => {
        const {editor, files} = await opened();
        setLiteral(editor, "add", "b", 3);
        expect(await editor.save()).toBe(true);
        expect([files.text(GRAPH_PATH), editor.dirty, editor.undo.depth]).toEqual([editor.text, false, 1]);
        files.announce([GRAPH_PATH]);
        await editor.whenSettled();
        expect([editor.changedOnDisk, editor.undo.depth]).toEqual([false, 1]);
    });

    test("a change on disk reloads a clean graph and clears its history, and only flags a dirty one", async () => {
        const {editor, files} = await opened();
        setLiteral(editor, "add", "b", 3);
        await editor.undo.undo();
        await files.write(GRAPH_PATH, textWithPrintAt(300));
        editor.fileChanged();
        await editor.whenSettled();
        expect([editor.document?.nodes[1].at, editor.undo.canRedo, editor.dirty]).toEqual([[300, 0], false, false]);
        setLiteral(editor, "add", "b", 4);
        await files.write(GRAPH_PATH, textWithPrintAt(320));
        editor.fileChanged();
        await editor.whenSettled();
        expect([editor.document?.nodes[1].at, editor.changedOnDisk, editor.dirty]).toEqual([[300, 0], true, true]);
    });

    test("saving over a file someone else saved asks: cancel keeps the graph, reload takes theirs, overwrite writes ours", async () => {
        const {editor, files, prompts} = await opened();
        const theirs = textWithPrintAt(500);
        await files.write(GRAPH_PATH, theirs);
        setLiteral(editor, "add", "b", 3);
        prompts.choiceAnswer = undefined;
        expect([await editor.save(), files.text(GRAPH_PATH), editor.dirty, prompts.askedTitles]).toEqual([false, theirs, true, [FILE_CONFLICT_TITLE]]);
        prompts.choiceAnswer = "reload";
        expect(await editor.save()).toBe(false);
        expect([editor.dirty, editor.document?.nodes[1].at]).toEqual([false, [500, 0]]);
        await files.write(GRAPH_PATH, textWithPrintAt(600));
        setLiteral(editor, "add", "b", 5);
        prompts.choiceAnswer = "overwrite";
        expect([await editor.save(), files.text(GRAPH_PATH), editor.dirty]).toEqual([true, editor.text, false]);
    });

    test("a file that is not a blueprint opens with its problem and no graph, and edits do nothing", async () => {
        const fixture = await blueprintFixture();
        await fixture.files.write(GRAPH_PATH, "{\"format\": \"other\"}");
        const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
        await editor.load();
        expect([editor.state, editor.problem?.includes("format"), connect(editor, {from: {nodeId: "a", pin: "b"}, to: {nodeId: "c", pin: "d"}, kind: "data"})]).toEqual([undefined, true, false]);
    });
});
