import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintPaletteEntry} from "../../project/blueprintReportApi";
import {BlueprintEditor} from "./blueprintEditor";
import {addNodeListedName, flagSettingsOf, listChoicesOf, listSettingsOf, nodeNamesListedIn, removeNodeListedName, setNodeFlag} from "./blueprintNodeListSettings";
import {GRAPH_PATH, queryText, TEST_PINS} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";

const COUNT_PINS = TEST_PINS["query.count"];
const PALETTE: readonly BlueprintPaletteEntry[] = ["Health", "LocalPosition", "Velocity"].map(name => ({title: `Count With ${name}`, category: "Queries", type: "query.count", values: {with: [name]}, pins: COUNT_PINS}));

async function opened(): Promise<BlueprintEditor> {
    const fixture = await blueprintFixture();
    await fixture.files.write(GRAPH_PATH, queryText());
    const editor = new BlueprintEditor(GRAPH_PATH, fixture.host);
    await editor.load();
    return editor;
}

describe("blueprint node list and flag settings", () => {
    test("query nodes hold with and without component lists and an includeDisabled flag, and other nodes hold none", () => {
        expect([listSettingsOf("query.forEach"), flagSettingsOf("query.first"), listSettingsOf("math.add"), flagSettingsOf("entity.hasComponent")]).toEqual([["with", "without"], ["includeDisabled"], [], []]);
        expect([nodeNamesListedIn({with: ["Health", 3]}, "with"), nodeNamesListedIn({with: "Health"}, "with"), nodeNamesListedIn({}, "without")]).toEqual([["Health"], [], []]);
    });

    test("a list offers the components the palette names for the node type that neither of its lists holds yet", () => {
        expect(listChoicesOf(PALETTE, "query.count", {with: ["Health"], without: ["Velocity"]})).toEqual(["LocalPosition"]);
        expect(listChoicesOf(PALETTE, "query.forEach", {})).toEqual([]);
    });

    test("adding and removing listed components and setting the flag are one undo step each, and a repeat or a missing index changes nothing", async () => {
        const editor = await opened(), valuesOf = () => editor.document!.nodes.find(node => node.id === "counted")!.values;
        expect([addNodeListedName(editor, "counted", "with", "Velocity"), addNodeListedName(editor, "counted", "with", "Velocity"), addNodeListedName(editor, "counted", "without", "LocalPosition")]).toEqual([true, false, true]);
        expect([removeNodeListedName(editor, "counted", "with", 0), removeNodeListedName(editor, "counted", "without", 4), setNodeFlag(editor, "counted", "includeDisabled", true)]).toEqual([true, false, true]);
        expect(valuesOf()).toEqual({with: ["Velocity"], without: ["LocalPosition"], includeDisabled: true});
        expect(editor.undo.history.doneOldestFirst).toEqual(["Add Filter Component", "Add Filter Component", "Remove Filter Component", "Set Setting"]);
        while (editor.undo.canUndo) await editor.undo.undo();
        expect(valuesOf()).toEqual({with: ["Health"]});
    });
});
