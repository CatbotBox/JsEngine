import {describe, expect, test} from "../../../engine/testing/harness";
import {withoutLink} from "./blueprintLinkEdits";
import {withoutNodes} from "./blueprintNodeEdits";
import {isLinkSelected, linkSelection, NO_BLUEPRINT_SELECTION, nodeSelection, prunedSelection, toggledNode, withNodesAdded} from "./blueprintSelection";
import {sampleState} from "./blueprintTestGraph";

describe("blueprint selection", () => {
    test("nodes toggle in and out, adding keeps each id once, and a selected wire clears selected nodes", () => {
        const selected = toggledNode(toggledNode(nodeSelection(["tick"]), "print"), "tick");
        expect([selected.nodes, withNodesAdded(selected, ["print", "add"]).nodes]).toEqual([["print"], ["print", "add"]]);
        expect(linkSelection(["tick.then", "print.in"]).nodes).toEqual([]);
        expect(isLinkSelected(linkSelection(["tick.then", "print.in"]), ["tick.then", "print.in"])).toBe(true);
    });

    test("pruning drops what the graph no longer has and keeps the same selection when nothing went", () => {
        const state = sampleState();
        const selection = nodeSelection(["tick", "print"]);
        expect(prunedSelection(selection, state)).toBe(selection);
        expect(prunedSelection(selection, withoutNodes(state, new Set(["print"]))).nodes).toEqual(["tick"]);
        expect(prunedSelection(linkSelection(["tick.then", "print.in"]), withoutLink(state, ["tick.then", "print.in"]))).toEqual(NO_BLUEPRINT_SELECTION);
    });
});
