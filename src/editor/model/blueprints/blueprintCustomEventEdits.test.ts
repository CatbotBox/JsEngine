import {describe, expect, test} from "../../../engine/testing/harness";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {eventNameProblem, eventParameterList, freshEventName, withRenamedEvent} from "./blueprintCustomEventEdits";
import {linksOf, nodesOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {customEventPaletteEntry} from "./blueprintGraphPalette";
import {withAddedParameter, withoutParameter, withRenamedParameter, withRetypedParameter} from "./blueprintParameterEdits";
import {allNodesOf} from "./blueprintPinEdits";
import {interopState} from "./blueprintTestGraph";

const SCORED = eventParameterList("scored");

function valuesOf(state: BlueprintState, nodeId: string): SceneJsonObject {
    return nodeValuesOf(allNodesOf(state).find(node => node.id === nodeId)!);
}

function withSecondEvent(state: BlueprintState, name: string): BlueprintState {
    return {...state, nodes: [...nodesOf(state), {id: "second", type: "event.custom", at: [0, 0], values: {event: name, parameters: []}}]};
}

describe("blueprint custom event edits", () => {
    test("renaming a custom event renames the graph's raise nodes for it, unless another node still declares the old name", () => {
        const renamed = withRenamedEvent(interopState(), "scored", "hit");
        expect([valuesOf(renamed, "scored").event, valuesOf(renamed, "raise")]).toEqual(["hit", {event: "Mover.hit", points: 1}]);
        const duplicated = withRenamedEvent(withSecondEvent(interopState(), "scored"), "second", "other");
        expect(valuesOf(duplicated, "raise").event).toBe("Mover.scored");
        const taken = withSecondEvent(interopState(), "other");
        expect(withRenamedEvent(taken, "scored", "other")).toBe(taken);
        expect(eventNameProblem(taken, "other")).toBe("A custom event named other already exists");
    });

    test("a parameter rename follows the event's pins and its raise nodes' links and values", () => {
        const renamed = withRenamedParameter(interopState(), SCORED, "points", "amount");
        expect([valuesOf(renamed, "scored").parameters, valuesOf(renamed, "raise")]).toEqual([[{name: "amount", type: "number"}], {event: "Mover.scored", amount: 1}]);
        expect(linksOf(renamed).slice(-1)).toEqual([["scored.amount", "raise.amount"]]);
    });

    test("adding, retyping and removing parameters keep the raise nodes' values in step", () => {
        const added = withAddedParameter(interopState(), SCORED, "combo", "integer");
        expect(valuesOf(added, "scored").parameters).toEqual([{name: "points", type: "number"}, {name: "combo", type: "integer"}]);
        expect(valuesOf(withRetypedParameter(interopState(), SCORED, "points", "boolean"), "raise")).toEqual({event: "Mover.scored"});
        const removed = withoutParameter(interopState(), SCORED, "points");
        expect([valuesOf(removed, "scored").parameters, valuesOf(removed, "raise"), linksOf(removed).length]).toEqual([[], {event: "Mover.scored"}, linksOf(interopState()).length - 1]);
    });

    test("the palette's custom event entry names an event no node declares yet", () => {
        const state = withSecondEvent(interopState(), "event1");
        expect(freshEventName(state)).toBe("event2");
        expect(customEventPaletteEntry(state)).toEqual({
            title: "Custom Event", category: "Events", type: "event.custom", values: {event: "event2", parameters: []}, pins: [{name: "then", direction: "out", type: "exec"}],
        });
    });
});
