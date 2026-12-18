import {describe, expect, test} from "../../../engine/testing/harness";
import type {SceneJsonObject} from "../../../engine/scene/sceneDocument";
import {freshFunctionName, functionNamed, functionNameProblem, functionParameterList, withFunction, withFunctionExported, withoutFunction, withRenamedFunction} from "./blueprintFunctionEdits";
import {linksOf, nodesOf, nodeValuesOf, variablesOf} from "./blueprintGraphJson";
import type {BlueprintState} from "./blueprintGraphJson";
import {freshParameterName, parameterNameProblem, withAddedParameter, withoutParameter, withRenamedParameter, withRetypedParameter} from "./blueprintParameterEdits";
import {allNodesOf} from "./blueprintPinEdits";
import {functionsOf} from "./blueprintShownGraph";
import {interopState, TEST_FUNCTION} from "./blueprintTestGraph";
import {withRenamedVariable} from "./blueprintVariableEdits";

const INPUTS = functionParameterList(TEST_FUNCTION, "inputs");
const OUTPUTS = functionParameterList(TEST_FUNCTION, "outputs");

function bodyOf(state: BlueprintState, name: string = TEST_FUNCTION): SceneJsonObject {
    return functionNamed(state, name)!;
}

function valuesOf(state: BlueprintState, nodeId: string): SceneJsonObject {
    return nodeValuesOf(allNodesOf(state).find(node => node.id === nodeId)!);
}

describe("blueprint function edits", () => {
    test("a new function takes a fresh name and starts with an entry node linked to a return node, with ids no graph uses", () => {
        const state = {...interopState(), nodes: [...nodesOf(interopState()), {id: "entry1", type: "event.tick", at: [0, 0], values: {}}]};
        const name = freshFunctionName(state);
        const added = bodyOf(withFunction(state, name), name);
        expect(name).toBe("function1");
        expect(added).toEqual({
            name: "function1", exported: false, inputs: [], outputs: [],
            nodes: [{id: "entry2", type: "function.entry", at: [0, 0], values: {}}, {id: "return1", type: "function.return", at: [320, 0], values: {}}],
            links: [["entry2.then", "return1.in"]],
        });
        expect(withFunction(state, TEST_FUNCTION)).toBe(state);
    });

    test("renaming a function renames the calls to it in every graph, and a taken or non-identifier name changes nothing", () => {
        const state = interopState();
        const renamed = withRenamedFunction(state, TEST_FUNCTION, "addScore");
        expect([functionsOf(renamed).map(each => each.name), valuesOf(renamed, "callAdd")]).toEqual([["addScore"], {function: "addScore", points: 3}]);
        const taken = withFunction(state, "other");
        expect(withRenamedFunction(taken, TEST_FUNCTION, "other")).toBe(taken);
        expect(withRenamedFunction(state, TEST_FUNCTION, "2nd")).toBe(state);
        expect(functionNameProblem(taken, "other")).toBe("A function named other already exists");
        expect(functionNameProblem(taken, "other", "other")).toBeUndefined();
    });

    test("removing a function leaves its calls for the report, and exporting changes only the flag", () => {
        const state = interopState();
        const removed = withoutFunction(state, TEST_FUNCTION);
        expect([functionsOf(removed), valuesOf(removed, "callAdd").function]).toEqual([[], TEST_FUNCTION]);
        expect(bodyOf(withFunctionExported(state, TEST_FUNCTION, !bodyOf(state).exported)).exported).toBe(true);
    });

    test("renaming an input renames the entry node's pin and each call's pin and value; renaming an output moves the return node's value", () => {
        const input = withRenamedParameter(interopState(), INPUTS, "points", "score");
        expect([bodyOf(input).inputs, linksOf(bodyOf(input)), valuesOf(input, "callAdd")]).toEqual([
            [{name: "score", type: "number"}], [["addEntry.then", "added.in"], ["addEntry.score", "double.a"]], {function: TEST_FUNCTION, score: 3},
        ]);
        expect(linksOf(input)).toEqual(linksOf(interopState()));
        const output = withRenamedParameter(interopState(), OUTPUTS, "total", "sum");
        expect([bodyOf(output).outputs, valuesOf(output, "added")]).toEqual([[{name: "sum", type: "number"}], {sum: 0}]);
    });

    test("a parameter name must be an identifier that no input, output or reserved pin uses", () => {
        const state = interopState();
        expect(parameterNameProblem(state, OUTPUTS, "points")).toBe("points is already a parameter here");
        expect(parameterNameProblem(state, INPUTS, "then")?.startsWith("then is taken")).toBe(true);
        expect(parameterNameProblem(state, INPUTS, "points", "points")).toBeUndefined();
        expect(withRenamedParameter(state, INPUTS, "points", "total")).toBe(state);
        expect([freshParameterName(state, INPUTS), freshParameterName(state, OUTPUTS)]).toEqual(["input1", "output1"]);
        expect(bodyOf(withAddedParameter(state, INPUTS, "input1", "vec2")).inputs).toEqual([{name: "points", type: "number"}, {name: "input1", type: "vec2"}]);
    });

    test("retyping keeps the values that still fit, and removing a parameter drops its links and values", () => {
        const retyped = withRetypedParameter(interopState(), INPUTS, "points", "string");
        expect([bodyOf(retyped).inputs, valuesOf(retyped, "callAdd"), linksOf(bodyOf(retyped)).length]).toEqual([[{name: "points", type: "string"}], {function: TEST_FUNCTION}, 2]);
        expect(valuesOf(withRetypedParameter(interopState(), INPUTS, "points", "integer"), "callAdd")).toEqual({function: TEST_FUNCTION, points: 3});
        const removed = withoutParameter(interopState(), INPUTS, "points");
        expect([bodyOf(removed).inputs, linksOf(bodyOf(removed)), valuesOf(removed, "callAdd")]).toEqual([[], [["addEntry.then", "added.in"]], {function: TEST_FUNCTION}]);
    });

    test("renaming a variable renames the nodes that use it in functions too", () => {
        const state = {...interopState(), functions: [{...bodyOf(interopState()), nodes: [...nodesOf(bodyOf(interopState())), {id: "get", type: "variable.get", at: [0, 0], values: {variable: "amount"}}]}]};
        const renamed = withRenamedVariable(state, "amount", "speed");
        expect([variablesOf(renamed)[0].name, valuesOf(renamed, "get"), valuesOf(renamed, "amount")]).toEqual(["speed", {variable: "speed"}, {variable: "speed"}]);
    });
});
