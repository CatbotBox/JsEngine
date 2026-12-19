import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintReportProblem} from "../../project/blueprintReportApi";
import {blueprintProblemText} from "./blueprintProblemText";

const MESSAGE = "says what is wrong";

function onNode(nodeId: string, subject: string): BlueprintReportProblem {
    return {nodeId, subject, message: MESSAGE};
}

function inGraph(subject: string): BlueprintReportProblem {
    return {subject, message: MESSAGE};
}

describe("blueprint problem text", () => {
    test("a node's problem names its input or setting without the node id or the values path, and the status line adds the node id", () => {
        const problems = [onNode("playOneShot1", "playOneShot1.clip"), onNode("count1", "values.with"), onNode("scored", "values.parameters[0].name"), onNode("field1", "Velocty"), onNode("add", "add")];
        expect(problems.map(problem => blueprintProblemText(problem, "onItsNode"))).toEqual([
            `clip: ${MESSAGE}`, `with: ${MESSAGE}`, `parameters: ${MESSAGE}`, `Velocty: ${MESSAGE}`, `add: ${MESSAGE}`,
        ]);
        expect(problems.map(problem => blueprintProblemText(problem, "inTheGraph"))).toEqual([
            `playOneShot1 clip: ${MESSAGE}`, `count1 with: ${MESSAGE}`, `scored parameters: ${MESSAGE}`, `field1 Velocty: ${MESSAGE}`, `add: ${MESSAGE}`,
        ]);
    });

    test("a node's problem about a graph setting, such as a node a predicted graph cannot use, names the setting the way the graph's problems do", () => {
        expect(blueprintProblemText(onNode("step", "settings.predicted"), "onItsNode")).toBe(`predicted: ${MESSAGE}`);
        expect(blueprintProblemText(onNode("step", "settings.predicted"), "inTheGraph")).toBe(`step predicted: ${MESSAGE}`);
    });

    test("a warning reads as a warning before its subject in both places, and an error or a problem with no severity reads without a label", () => {
        const warning: BlueprintReportProblem = {...onNode("ray", "settings.predicted"), severity: "warning"};
        expect([blueprintProblemText(warning, "onItsNode"), blueprintProblemText(warning, "inTheGraph")]).toEqual([`warning: predicted: ${MESSAGE}`, `warning: ray predicted: ${MESSAGE}`]);
        expect(blueprintProblemText({...inGraph("settings.predicted"), severity: "warning"}, "inTheGraph")).toBe(`warning: predicted: ${MESSAGE}`);
        expect([blueprintProblemText({...onNode("ray", "settings.predicted"), severity: "error"}, "onItsNode"), blueprintProblemText(onNode("ray", "settings.predicted"), "onItsNode")]).toEqual([`predicted: ${MESSAGE}`, `predicted: ${MESSAGE}`]);
    });

    test("a graph's problem names the Inspector setting, list, variable or function part instead of its path in the file", () => {
        const subjects = [
            "component.requires[0]", "settings.after[2]", "settings.before[0]", "component.name", "settings.predicted", "variables[1].name", "variables[0].default",
            "functions[3].inputs[1].name", "functions[3].outputs[0].name", "functions[2].name", "functions[1].nodes", "functions[2]", "ghost.value",
        ];
        expect(subjects.map(subject => blueprintProblemText(inGraph(subject), "inTheGraph"))).toEqual([
            "Requires", "Runs after", "Runs before", "name", "predicted", "variable name", "variable default",
            "function input name", "function output name", "function name", "function", "function", "ghost.value",
        ].map(label => `${label}: ${MESSAGE}`));
    });
});
