import {describe, expect, test} from "../../../engine/testing/harness";
import {linksOf, nodesOf} from "./blueprintGraphJson";
import {withAddedNodes, withNodePositions, withNodeValue, withoutNodes} from "./blueprintNodeEdits";
import {sampleState} from "./blueprintTestGraph";

describe("blueprint node edits", () => {
    test("added nodes get fresh readable ids, whole-unit positions and their own values, and the rest of the file stays", () => {
        const before = sampleState();
        const {state, ids} = withAddedNodes(before, [{type: "debug.print", at: [10.4, 20.6], values: {value: 1}}, {type: "debug.print", at: [0, 0], values: {}}]);
        expect(ids).toEqual(["print1", "print2"]);
        expect(nodesOf(state).at(-2)).toEqual({id: "print1", type: "debug.print", at: [10, 21], values: {value: 1}});
        expect([state.editorNote, nodesOf(before).length]).toEqual(["kept", 4]);
    });

    test("added nodes skip ids that the graph's functions already use", () => {
        const withFunction = {...sampleState(), functions: [{name: "shout", exported: false, inputs: [], outputs: [], nodes: [{id: "print1", type: "debug.print", at: [0, 0], values: {}}], links: []}]};
        expect(withAddedNodes(withFunction, [{type: "debug.print", at: [0, 0], values: {}}]).ids).toEqual(["print2"]);
    });

    test("removing nodes removes every link that touches them", () => {
        const state = withoutNodes(sampleState(), new Set(["print"]));
        expect([nodesOf(state).map(node => node.id), linksOf(state)]).toEqual([["tick", "add", "amount"], []]);
    });

    test("moving sets the listed nodes' positions in whole graph units", () => {
        const state = withNodePositions(sampleState(), new Map([["add", [12.5, -3.2]]]));
        expect(nodesOf(state).map(node => node.at)).toEqual([[0, 0], [240, 0], [13, -3], [0, 320]]);
    });

    test("a value is set under its pin or setting name, and clearing it removes the key so the pin's fallback applies", () => {
        const set = withNodeValue(sampleState(), "add", "b", 5);
        const cleared = withNodeValue(set, "add", "a", undefined);
        expect([nodesOf(set)[2].values, nodesOf(cleared)[2].values]).toEqual([{a: 2, b: 5}, {b: 5}]);
    });
});
