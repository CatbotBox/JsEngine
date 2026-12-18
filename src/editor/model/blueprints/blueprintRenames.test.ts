import {describe, expect, test} from "../../../engine/testing/harness";
import {eventParameterList, withRenamedEvent} from "./blueprintCustomEventEdits";
import {nodesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withoutParameter, withRenamedParameter} from "./blueprintParameterEdits";
import {nameChanges} from "./blueprintNameChanges";
import {blueprintRenamesOf, hasRenames} from "./blueprintRenames";
import {interopState} from "./blueprintTestGraph";
import {withoutVariable, withRenamedVariable, withVariable} from "./blueprintVariableEdits";

const SCORED = eventParameterList("scored");
const NO_PARAMETER_CHANGES = {renamed: new Map(), removed: []};

function withComponentNamed(state: BlueprintState, name: string): BlueprintState {
    return {...state, component: {name, category: "Blueprints", requires: [], includeDisabled: false}};
}

describe("blueprint rename detection", () => {
    test("a save that renames nothing finds no renames, even when it moves nodes or changes literals", () => {
        const saved = interopState(), moved = {...saved, nodes: nodesOf(saved).map(node => ({...node, at: [9, 9]}))};
        expect([hasRenames(blueprintRenamesOf(saved, saved)), hasRenames(blueprintRenamesOf(saved, moved))]).toEqual([false, false]);
    });

    test("a custom event renamed on its node renames the raised Component.event name", () => {
        const renames = blueprintRenamesOf(interopState(), withRenamedEvent(interopState(), "scored", "hit"));
        expect([renames.raisedEvents, renames.typeNames.size, renames.systemNames.size]).toEqual([new Map([["Mover.scored", {to: "Mover.hit", parameters: NO_PARAMETER_CHANGES}]]), 0, 0]);
    });

    test("a renamed component renames its type, its Started tag, its system and every event it declares", () => {
        const renames = blueprintRenamesOf(interopState(), withComponentNamed(withRenamedEvent(interopState(), "scored", "hit"), "Walker"));
        expect(renames).toEqual({
            typeNames: new Map([["Mover", "Walker"], ["MoverStarted", "WalkerStarted"]]),
            fields: new Map(),
            systemNames: new Map([["MoverSystem", "WalkerSystem"]]),
            raisedEvents: new Map([["Mover.scored", {to: "Walker.hit", parameters: NO_PARAMETER_CHANGES}]]),
        });
    });

    test("a renamed or removed event parameter is found on the same event node", () => {
        const renamed = blueprintRenamesOf(interopState(), withRenamedParameter(interopState(), SCORED, "points", "amount"));
        const removed = blueprintRenamesOf(interopState(), withoutParameter(interopState(), SCORED, "points"));
        expect([renamed.raisedEvents.get("Mover.scored"), removed.raisedEvents.get("Mover.scored")]).toEqual([
            {to: "Mover.scored", parameters: {renamed: new Map([["points", "amount"]]), removed: []}},
            {to: "Mover.scored", parameters: {renamed: new Map(), removed: ["points"]}},
        ]);
    });

    test("a parameter gone from its place is renamed only to a new name in that place, otherwise it was removed", () => {
        expect([
            nameChanges(["a", "b"], ["a", "c"]),
            nameChanges(["a", "b"], ["b"]),
            nameChanges(["a", "b"], ["b", "a"]),
            nameChanges(["a"], ["x", "y"]),
        ]).toEqual([
            {renamed: new Map([["b", "c"]]), removed: []},
            {renamed: new Map(), removed: ["a"]},
            NO_PARAMETER_CHANGES,
            {renamed: new Map([["a", "x"]]), removed: []},
        ]);
    });

    test("an event whose old name another node still declares, or that was removed, is not renamed", () => {
        const duplicated = {...interopState(), nodes: [...nodesOf(interopState()), {id: "second", type: "event.custom", at: [0, 0], values: {event: "scored", parameters: []}}]};
        const renamedFirst = withRenamedEvent(duplicated, "scored", "hit");
        const withoutEvent = {...interopState(), nodes: nodesOf(interopState()).filter(node => node.id !== "scored")};
        expect([hasRenames(blueprintRenamesOf(duplicated, renamedFirst)), hasRenames(blueprintRenamesOf(interopState(), withoutEvent))]).toEqual([false, false]);
    });

    test("a variable renamed in its place renames the Component.variable field it gives, and a removed variable renames nothing", () => {
        const renamed = withRenamedVariable(interopState(), "amount", "speed");
        const replaced = withVariable(withoutVariable(interopState(), "amount"), "speed", "number");
        const removed = withoutVariable(withVariable(interopState(), "speed", "number"), "amount");
        expect([
            blueprintRenamesOf(interopState(), renamed).fields,
            blueprintRenamesOf(interopState(), withComponentNamed(renamed, "Walker")).fields,
            blueprintRenamesOf(interopState(), replaced).fields,
            hasRenames(blueprintRenamesOf(withVariable(interopState(), "speed", "number"), removed)),
        ]).toEqual([new Map([["Mover.amount", "Mover.speed"]]), new Map([["Mover.amount", "Walker.speed"]]), new Map([["Mover.amount", "Mover.speed"]]), false]);
    });
});
