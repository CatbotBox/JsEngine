import {describe, expect, test} from "../../engine/testing/harness";
import {LaunchParameters} from "../../engine/project/launchParameters";
import {launchedInsideAnEditor, MAX_NESTING_DEPTH, nestingDepthOf, nestingRefusalOf, projectWorldQueryOf} from "./editorNesting";

const NESTED_PROJECT = "demo/2d";

function parameters(query: string): LaunchParameters {
    return LaunchParameters.fromQuery(query);
}

function launchedWith(query: string): Record<string, string> {
    return Object.fromEntries(new URLSearchParams(query));
}

describe("editor nesting (an editor opening a project that is itself an editor)", () => {
    test("an editor without a depth is the top level; the depth is a whole number, anything else counts as the limit", () => {
        expect(nestingDepthOf(undefined)).toBe(0);
        expect(nestingDepthOf(parameters(""))).toBe(0);
        expect(nestingDepthOf(parameters("nesting-depth=1"))).toBe(1);
        expect(nestingDepthOf(parameters("nesting-depth=%201%20"))).toBe(1);
        for (const malformed of ["-1", "1.5", "one", "Infinity"]) expect(nestingDepthOf(parameters(`nesting-depth=${malformed}`))).toBe(MAX_NESTING_DEPTH);
    });

    test("an editor at any depth below the top was launched inside another editor, which relays its project server", () => {
        expect(launchedInsideAnEditor(undefined)).toBe(false);
        expect(launchedInsideAnEditor(parameters("project=src/editor/app"))).toBe(false);
        expect(launchedInsideAnEditor(parameters(projectWorldQueryOf(undefined)))).toBe(true);
        expect(launchedInsideAnEditor(parameters("nesting-depth=nope"))).toBe(true);
    });

    test("the project world is launched one level deeper, opening the nested project if one was named, else nothing", () => {
        expect(launchedWith(projectWorldQueryOf(undefined))).toEqual({"nesting-depth": "1"});
        expect(launchedWith(projectWorldQueryOf(parameters("project=src/editor/app")))).toEqual({"nesting-depth": "1"});
        expect(launchedWith(projectWorldQueryOf(parameters(`project=src/editor/app&nested-project=${NESTED_PROJECT}`)))).toEqual({"nesting-depth": "1", project: NESTED_PROJECT});
        expect(launchedWith(projectWorldQueryOf(parameters(`nesting-depth=1&nested-project=${NESTED_PROJECT}`)))).toEqual({"nesting-depth": "2", project: NESTED_PROJECT});
        expect(launchedWith(projectWorldQueryOf(parameters("nested-project=%20%20")))).toEqual({"nesting-depth": "1"});
    });

    test("editors open projects until the depth limit, and refuse at it, so an editor opening itself cannot nest forever", () => {
        let depthParameters: LaunchParameters | undefined;
        const opened: number[] = [];
        while (nestingRefusalOf(depthParameters) === undefined && opened.length <= MAX_NESTING_DEPTH) {
            opened.push(nestingDepthOf(depthParameters));
            depthParameters = parameters(projectWorldQueryOf(depthParameters));
        }
        expect(opened).toEqual([0, 1]);
        expect(nestingRefusalOf(depthParameters)).toBe(`This editor runs ${MAX_NESTING_DEPTH} levels deep inside other editors, the most allowed (${MAX_NESTING_DEPTH}), so it opens no project`);
        expect(nestingRefusalOf(parameters("nesting-depth=nope"))).toBeDefined();
    });
});
