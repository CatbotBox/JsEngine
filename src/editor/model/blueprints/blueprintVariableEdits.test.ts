import {describe, expect, test} from "../../../engine/testing/harness";
import {nodesOf, variablesOf} from "./blueprintGraphJson";
import {variableNameProblem, withoutVariable, withRenamedVariable, withRetypedVariable, withVariable, withVariableDefault} from "./blueprintVariableEdits";
import {sampleState} from "./blueprintTestGraph";

describe("blueprint variable edits", () => {
    test("a new variable starts at its type's default, and a bad or taken name adds nothing", () => {
        const state = sampleState();
        expect(variablesOf(withVariable(state, "aim", "vec2")).at(-1)).toEqual({name: "aim", type: "vec2", default: [0, 0]});
        expect(withVariable(state, "amount", "number")).toBe(state);
        expect(withVariable(state, "2fast", "number")).toBe(state);
        expect(variableNameProblem(state, "amount")).toBe("A variable named amount already exists");
        expect(variableNameProblem(state, "amount", "amount")).toBeUndefined();
    });

    test("renaming a variable renames the nodes whose variable setting names it", () => {
        const renamed = withRenamedVariable(sampleState(), "amount", "speed");
        expect([variablesOf(renamed)[0].name, nodesOf(renamed)[3].values]).toEqual(["speed", {variable: "speed"}]);
    });

    test("renaming a variable renames the graph's own Component.variable field references and leaves other components' fields", () => {
        const fields = [{id: "own", type: "entity.getField", at: [0, 0], values: {field: "Mover.amount"}}, {id: "other", type: "field.get", at: [0, 0], values: {field: "Spawner.amount"}}];
        const renamed = withRenamedVariable({...sampleState(), nodes: [...nodesOf(sampleState()), ...fields]}, "amount", "speed");
        expect(nodesOf(renamed).slice(-2).map(node => node.values)).toEqual([{field: "Mover.speed"}, {field: "Spawner.amount"}]);
    });

    test("retyping keeps a default that still fits and resets one that does not", () => {
        const integer = withRetypedVariable(sampleState(), "amount", "integer");
        const text = withRetypedVariable(sampleState(), "amount", "string");
        expect([variablesOf(integer)[0].default, variablesOf(text)[0]]).toEqual([1, {name: "amount", type: "string", default: ""}]);
    });

    test("a default must fit the variable's type, and removing a variable leaves its nodes for the compiler to report", () => {
        const state = sampleState();
        expect(variablesOf(withVariableDefault(state, "amount", 2.5))[0].default).toBe(2.5);
        expect(withVariableDefault(state, "amount", "fast")).toBe(state);
        const removed = withoutVariable(state, "amount");
        expect([variablesOf(removed), nodesOf(removed).length]).toEqual([[], 4]);
    });
});
