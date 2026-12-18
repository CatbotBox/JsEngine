import {describe, expect, test} from "../../../engine/testing/harness";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {eventParameterList, withRenamedEvent} from "./blueprintCustomEventEdits";
import {linksOf, nodesOf, nodeValuesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {withoutParameter, withRenamedParameter} from "./blueprintParameterEdits";
import {allNodesOf} from "./blueprintPinEdits";
import {withRenamesApplied, withRenamesAppliedToText} from "./blueprintRenameRewrites";
import {blueprintRenamesOf} from "./blueprintRenames";
import type {BlueprintRenames} from "./blueprintRenames";
import {moverUserState, moverUserText, USER_PATH} from "./blueprintRenameTestGraph";
import {interopState, sampleState} from "./blueprintTestGraph";
import {withRenamedVariable} from "./blueprintVariableEdits";

const SCORED = eventParameterList("scored");
const WALKER_COMPONENT = {name: "Walker", category: "Blueprints", requires: [], includeDisabled: false};

function renamesTo(saving: BlueprintState): BlueprintRenames {
    return blueprintRenamesOf(interopState(), saving);
}

function valuesOf(state: BlueprintState, nodeId: string): SceneJsonObject {
    return nodeValuesOf(allNodesOf(state).find(node => node.id === nodeId)!);
}

function eventsRaised(state: BlueprintState): readonly unknown[] {
    return ["raiseScored", "raiseOwn", "raiseInFunction"].map(nodeId => valuesOf(state, nodeId).event);
}

describe("blueprint rename rewrites", () => {
    test("a renamed event renames the raise nodes for it in every graph of another file, and leaves another component's event of the same name", () => {
        const rewritten = withRenamesApplied(moverUserState(), renamesTo(withRenamedEvent(interopState(), "scored", "hit")));
        expect([eventsRaised(rewritten), linksOf(rewritten)]).toEqual([["Mover.hit", "Spawner.scored", "Mover.hit"], linksOf(moverUserState())]);
    });

    test("a renamed component renames field, component, Started tag, raise and system order references to it", () => {
        const rewritten = withRenamesApplied(moverUserState(), renamesTo({...interopState(), component: WALKER_COMPONENT}));
        expect([
            eventsRaised(rewritten),
            valuesOf(rewritten, "readAmount"),
            valuesOf(rewritten, "hasMover"),
            valuesOf(rewritten, "hasStarted"),
            (rewritten.settings as SceneJsonObject).after,
        ]).toEqual([["Walker.scored", "Spawner.scored", "Walker.scored"], {field: "Walker.amount"}, {component: "Walker"}, {component: "WalkerStarted"}, ["WalkerSystem", "InputSystem"]]);
    });

    test("a renamed component is renamed in another graph's requires, and its system in its after and before lists, keeping the other names", () => {
        const user = moverUserState(), listing: BlueprintState = {
            ...user,
            component: {...user.component as SceneJsonObject, requires: ["Mover", "LocalPosition", "MoverStarted"]},
            settings: {...user.settings as SceneJsonObject, after: ["InputSystem", "MoverSystem"], before: ["MoverSystem"]},
        };
        const rewritten = withRenamesApplied(listing, renamesTo({...interopState(), component: WALKER_COMPONENT}));
        const component = rewritten.component as SceneJsonObject, settings = rewritten.settings as SceneJsonObject;
        expect([component.requires, settings.after, settings.before]).toEqual([["Walker", "LocalPosition", "WalkerStarted"], ["InputSystem", "WalkerSystem"], ["WalkerSystem"]]);
    });

    test("a renamed component is renamed inside the with and without lists of query nodes, keeping the other names in them", () => {
        const user = moverUserState(), queried: BlueprintState = {...user, nodes: [
            ...nodesOf(user),
            {id: "eachMover", type: "query.forEach", at: [0, 600], values: {with: ["Mover", "Velocity"], without: ["MoverStarted"], includeDisabled: true}},
            {id: "countMoving", type: "query.count", at: [0, 760], values: {with: ["Velocity"], without: []}},
            {id: "firstMover", type: "query.first", at: [0, 920], values: {with: ["Mover"]}},
        ]};
        const rewritten = withRenamesApplied(queried, renamesTo({...interopState(), component: WALKER_COMPONENT}));
        expect([valuesOf(rewritten, "eachMover"), valuesOf(rewritten, "countMoving"), valuesOf(rewritten, "firstMover")]).toEqual([
            {with: ["Walker", "Velocity"], without: ["WalkerStarted"], includeDisabled: true}, {with: ["Velocity"], without: []}, {with: ["Walker"]},
        ]);
    });

    test("a renamed event parameter moves the raise nodes' links and values to the new pin name", () => {
        const rewritten = withRenamesApplied(moverUserState(), renamesTo(withRenamedParameter(interopState(), SCORED, "points", "amount")));
        expect([valuesOf(rewritten, "raiseScored"), valuesOf(rewritten, "raiseOwn"), linksOf(rewritten)]).toEqual([
            {event: "Mover.scored", amount: 1},
            {event: "Spawner.scored", points: 2},
            [
                ["tick.then", "raiseScored.in"], ["self.entity", "raiseScored.entity"], ["add.result", "raiseScored.amount"],
                ["raiseScored.then", "raiseOwn.in"], ["self.entity", "raiseOwn.entity"], ["add.result", "raiseOwn.points"], ["self.entity", "hasMover.entity"],
            ],
        ]);
        expect(linksOf((rewritten.functions as SceneJsonObject[])[0])).toEqual([["fireEntry.then", "raiseInFunction.in"], ["fireSelf.entity", "raiseInFunction.entity"], ["fireEntry.points", "raiseInFunction.amount"]]);
    });

    test("a removed event parameter drops the raise nodes' links and values for it", () => {
        const rewritten = withRenamesApplied(moverUserState(), renamesTo(withoutParameter(interopState(), SCORED, "points")));
        expect([valuesOf(rewritten, "raiseScored"), linksOf(rewritten)]).toEqual([
            {event: "Mover.scored"},
            [
                ["tick.then", "raiseScored.in"], ["self.entity", "raiseScored.entity"],
                ["raiseScored.then", "raiseOwn.in"], ["self.entity", "raiseOwn.entity"], ["add.result", "raiseOwn.points"], ["self.entity", "hasMover.entity"],
            ],
        ]);
    });

    test("a document that names nothing renamed comes back unchanged, and its text byte for byte", () => {
        const renames = renamesTo({...withRenamedEvent(interopState(), "scored", "hit"), component: {name: "Walker", category: "Blueprints", requires: [], includeDisabled: false}});
        const unrelated = sampleState(), oddlySpaced = JSON.stringify(moverUserState());
        const nothingRenamed = renamesTo(interopState());
        expect([withRenamesApplied(unrelated, renames) === unrelated, withRenamesAppliedToText(oddlySpaced, USER_PATH, nothingRenamed) === oddlySpaced]).toEqual([true, true]);
        expect(withRenamesAppliedToText(oddlySpaced, USER_PATH, renames)).toBe(withRenamesAppliedToText(moverUserText(), USER_PATH, renames));
    });

    test("a renamed variable renames other graphs' field references to it, with the component's new name when that changed too", () => {
        const renamed = withRenamedVariable(interopState(), "amount", "speed");
        const walker = {...renamed, component: {name: "Walker", category: "Blueprints", requires: [], includeDisabled: false}};
        expect([
            valuesOf(withRenamesApplied(moverUserState(), renamesTo(renamed)), "readAmount"),
            valuesOf(withRenamesApplied(moverUserState(), renamesTo(walker)), "readAmount"),
            eventsRaised(withRenamesApplied(moverUserState(), renamesTo(renamed))),
        ]).toEqual([{field: "Mover.speed"}, {field: "Walker.speed"}, ["Mover.scored", "Spawner.scored", "Mover.scored"]]);
    });
});
