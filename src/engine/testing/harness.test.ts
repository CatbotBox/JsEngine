import {isDeepStrictEqual} from "node:util";
import {describe, expect, test} from "./harness";
import {equalIgnoringUndefinedKeys} from "./equalValues";

class Point {
    public x = 1;
    public label: string | undefined = undefined;
}

function loop(): object {
    const node: {self?: object} = {};
    node.self = node;
    return node;
}

function runtimeFindsEqual(a: unknown, b: unknown): boolean {
    try {
        expect(a).toEqual(b);
        return true;
    } catch {
        return false;
    }
}

const EQUAL = true, DIFFERENT = false;
const COMPARISONS: readonly (readonly [string, unknown, unknown, boolean])[] = [
    ["a key holding undefined and a missing key", {a: 1, b: undefined}, {a: 1}, EQUAL],
    ["the same the other way round", {a: 1}, {a: 1, b: undefined}, EQUAL],
    ["such keys inside arrays, objects, maps and sets", [[{a: undefined}], {o: {a: undefined}}, new Map([["k", {a: undefined}]]), new Set([{a: undefined}])], [[{}], {o: {}}, new Map([["k", {}]]), new Set([{}])], EQUAL],
    ["a class instance and a plain object with its values", new Point(), {x: 1}, EQUAL],
    ["objects that hold themselves", loop(), loop(), EQUAL],
    ["typed arrays, dates and not-a-number", [new Float32Array([1, 2]), new Date(5), NaN], [new Float32Array([1, 2]), new Date(5), NaN], EQUAL],
    ["a null and a missing key", {a: null}, {}, DIFFERENT],
    ["another value", {a: 1}, {a: 2}, DIFFERENT],
    ["one key more", {a: 1, b: 2}, {a: 1}, DIFFERENT],
    ["one map entry more", new Map([["k", 1], ["l", 2]]), new Map([["k", 1]]), DIFFERENT],
    ["another set member", new Set([{a: 1}]), new Set([{a: 2}]), DIFFERENT],
    ["one array item more", [1, 2], [1], DIFFERENT],
    ["zero and minus zero", [0], [-0], DIFFERENT],
    ["a typed array and a plain one", new Float32Array([1]), [1], DIFFERENT],
    ["errors with different messages", new Error("a"), new Error("b"), DIFFERENT],
];

describe("toEqual", () => {
    for (const [name, a, b, expected] of COMPARISONS) {
        test(`${name}: ${expected ? "equal" : "different"}, as on every runtime`, () => {
            expect([runtimeFindsEqual(a, b), equalIgnoringUndefinedKeys(isDeepStrictEqual)(a, b)]).toEqual([expected, expected]);
        });
    }
});
