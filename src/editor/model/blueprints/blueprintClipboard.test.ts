import {describe, expect, test} from "../../../engine/testing/harness";
import {BLUEPRINT_CLIPBOARD_FORMAT, clipboardTextOf, parseBlueprintClipboard, withPastedNodes} from "./blueprintClipboard";
import {linksOf, nodesOf} from "./blueprintGraphJson";
import {sampleState} from "./blueprintTestGraph";

describe("the blueprint clipboard", () => {
    test("copied text holds the chosen nodes and only the links among them, and nothing chosen copies nothing", () => {
        const text = clipboardTextOf(sampleState(), new Set(["add", "print", "amount"]))!;
        const clipboard = parseBlueprintClipboard(text)!;
        expect([clipboard.nodes.map(node => node.id), clipboard.links]).toEqual([["print", "add", "amount"], [["add.value", "print.value"]]]);
        expect(clipboardTextOf(sampleState(), new Set())).toBeUndefined();
    });

    test("text that is not copied nodes, or whose links leave the copied nodes, is no clipboard", () => {
        const node = {id: "a", type: "math.add", at: [0, 0], values: {}};
        const texts = [
            "not json",
            JSON.stringify({format: "other", nodes: [node], links: []}),
            JSON.stringify({format: BLUEPRINT_CLIPBOARD_FORMAT, nodes: [], links: []}),
            JSON.stringify({format: BLUEPRINT_CLIPBOARD_FORMAT, nodes: [{...node, id: "a.b"}], links: []}),
            JSON.stringify({format: BLUEPRINT_CLIPBOARD_FORMAT, nodes: [node, node], links: []}),
            JSON.stringify({format: BLUEPRINT_CLIPBOARD_FORMAT, nodes: [node], links: [["a.value", "b.in"]]}),
        ];
        expect(texts.map(parseBlueprintClipboard)).toEqual(texts.map(() => undefined));
    });

    test("pasting gives the nodes fresh ids, keeps their layout with its corner at the point, and remaps their links", () => {
        const state = sampleState();
        const clipboard = parseBlueprintClipboard(clipboardTextOf(state, new Set(["add", "print"]))!)!;
        const pasted = withPastedNodes(state, clipboard, {x: 1000, y: 500});
        expect(pasted.ids).toEqual(["print1", "add1"]);
        expect(nodesOf(pasted.state).slice(4).map(node => [node.id, node.at, node.values])).toEqual([["print1", [1240, 500], {}], ["add1", [1000, 660], {a: 2}]]);
        expect(linksOf(pasted.state).at(-1)).toEqual(["add1.value", "print1.value"]);
    });

    test("pasted nodes skip ids that the graph's functions already use", () => {
        const state = {...sampleState(), functions: [{name: "sum", exported: false, inputs: [], outputs: [], nodes: [{id: "add1", type: "math.add", at: [0, 0], values: {}}], links: []}]};
        const clipboard = parseBlueprintClipboard(clipboardTextOf(state, new Set(["add"]))!)!;
        expect(withPastedNodes(state, clipboard, {x: 0, y: 0}).ids).toEqual(["add2"]);
    });
});
