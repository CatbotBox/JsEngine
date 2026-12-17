import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintEditor} from "./blueprintEditor";
import {linksOf} from "./blueprintGraphJson";
import {paletteChoices} from "./blueprintPalette";
import {addPaletteNode} from "./blueprintPaletteDrop";
import type {BlueprintPinTarget} from "./blueprintPinRules";
import {GRAPH_PATH, TEST_PALETTE} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

const TICK_THEN: BlueprintPinTarget = {end: {nodeId: "tick", pin: "then"}, pin: {name: "then", direction: "out", type: "exec"}};
const ENTITY_INPUT: BlueprintPinTarget = {end: {nodeId: "destroy", pin: "entity"}, pin: {name: "entity", direction: "in", type: "entity"}};
const ADD_VALUE: BlueprintPinTarget = {end: {nodeId: "add", pin: "value"}, pin: {name: "value", direction: "out", type: "number"}};

function titles(entries: readonly {readonly title: string}[]): string[] {
    return entries.map(entry => entry.title);
}

describe("the blueprint palette", () => {
    test("entries rank by title prefix, then word starts, then substrings across title, category and type", () => {
        expect(titles(paletteChoices(TEST_PALETTE, "", undefined))).toEqual(titles(TEST_PALETTE));
        expect(titles(paletteChoices(TEST_PALETTE, "math", undefined))).toEqual(["Add", "Round"]);
        expect(titles(paletteChoices(TEST_PALETTE, "r", undefined))).toEqual(["Round", "Print", "Get amount"]);
    });

    test("opened from a pin, entries whose own pins cannot take it drop out, node types the graph does not use yet included", () => {
        expect(titles(paletteChoices(TEST_PALETTE, "", TICK_THEN))).toEqual(["Print"]);
        expect(titles(paletteChoices(TEST_PALETTE, "", ADD_VALUE))).toEqual(["Print", "Add", "Round"]);
        expect(titles(paletteChoices(TEST_PALETTE, "", ENTITY_INPUT))).toEqual(["Self"]);
        expect(titles(paletteChoices(TEST_PALETTE, "ro", ADD_VALUE))).toEqual(["Round"]);
    });

    test("a node added from a pin's palette connects to its first fitting pin once its report arrives, in the same undo step", async () => {
        const fixture = await blueprintFixture();
        const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
        await editor.load();
        await editor.whenSettled();
        const id = addPaletteNode(editor, TEST_PALETTE[3], {x: 400, y: 160}, ADD_VALUE);
        expect([id, editor.selection.nodes, linksOf(editor.state!).length]).toEqual(["round1", ["round1"], 2]);
        fixture.scheduler.runAll();
        await editor.whenSettled();
        expect([linksOf(editor.state!).at(-1), editor.undo.depth, editor.undo.undoLabel]).toEqual([["add.value", "round1.value"], 1, "Add Round"]);
        await editor.undo.undo();
        expect([editor.document?.nodes.length, linksOf(editor.state!).length]).toEqual([4, 2]);
    });

    test("a node dropped for an input is placed to the pin's left, and one undone before its report arrives connects nothing", async () => {
        const fixture = await blueprintFixture();
        const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
        await editor.load();
        const printValue: BlueprintPinTarget = {end: {nodeId: "print", pin: "value"}, pin: {name: "value", direction: "in", type: "any"}};
        addPaletteNode(editor, TEST_PALETTE[4], {x: 600, y: 300}, printValue);
        expect(editor.document?.nodes.at(-1)?.at).toEqual([400, 300]);
        await editor.undo.undo();
        fixture.scheduler.runAll();
        await editor.whenSettled();
        expect([editor.document?.nodes.length, linksOf(editor.state!)]).toEqual([4, [["tick.then", "print.in"], ["add.value", "print.value"]]]);
    });
});
