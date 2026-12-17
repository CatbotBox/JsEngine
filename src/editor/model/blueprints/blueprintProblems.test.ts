import {describe, expect, test} from "../../../engine/testing/harness";
import type {BlueprintReport} from "../../project/blueprintReportApi";
import {graphProblems, nodeIdOfGeneratedLine, problemsByNode} from "./blueprintProblems";

const NODE_IDS: ReadonlySet<string> = new Set(["tick", "print"]);
const REPORT: BlueprintReport = {
    paletteKey: "",
    palette: [],
    nodes: [],
    problems: [
        {nodeId: "print", subject: "print.value", message: "needs a link"},
        {subject: "variables[0].name", message: "must be an identifier"},
        {nodeId: "print", subject: "values.x", message: "no input named x"},
        {nodeId: "gone", subject: "links[2]", message: "gone.then names no node"},
    ],
    generatedFile: "",
    nodeMap: [{nodeId: "tick", firstLine: 10, lastLine: 30}, {nodeId: "print", firstLine: 12, lastLine: 14}],
};

describe("blueprint problems", () => {
    test("problems group by their node, and those with no node in the graph are the graph's", () => {
        expect([...problemsByNode(REPORT, NODE_IDS)].map(([id, problems]) => [id, problems.length])).toEqual([["print", 2]]);
        expect(graphProblems(REPORT, NODE_IDS).map(problem => problem.subject)).toEqual(["variables[0].name", "links[2]"]);
    });

    test("a generated line maps to the narrowest node whose lines hold it", () => {
        expect([10, 13, 14, 15, 31].map(line => nodeIdOfGeneratedLine(REPORT.nodeMap, line))).toEqual(["tick", "print", "print", "tick", undefined]);
    });
});
