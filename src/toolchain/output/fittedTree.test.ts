import {describe, expect, test} from "../../engine/testing/harness";
import {textNode} from "../projectData/textTree";
import type {TextNode} from "../projectData/textTree";
import {fittedTreeLines} from "./fittedTree";
import type {TreeLimits} from "./fittedTree";

const LIMITS: TreeLimits = {lines: 10, characters: 200, lineCharacters: 30};
const HINT = "name a part";
const PARENTS = 9;
const MANY = 40;

function numbered(count: number, childrenOf: (index: number) => readonly TextNode[] = () => []): TextNode[] {
    return Array.from({length: count}, (_, index) => textNode(`n${index}`, childrenOf(index)));
}

describe("fitting a tree of lines into the output limit", () => {
    test("a tree that fits is printed whole, without a note", () => {
        expect(fittedTreeLines([textNode("root", numbered(2))], HINT, LIMITS)).toEqual(["root", "  n0", "  n1"]);
    });

    test("one that does not fit closes its deepest levels and counts what is inside", () => {
        const lines = fittedTreeLines(numbered(PARENTS, () => numbered(2)), HINT, LIMITS);
        expect(lines.length).toBe(PARENTS + 1);
        expect([lines[0], lines[PARENTS]]).toEqual(["n0 (+2)", "… (+n) = n lines inside; name a part"]);
    });

    test("a level with too many lines is cut, and the note says how many are left out", () => {
        const lines = fittedTreeLines([textNode("root", numbered(MANY))], HINT, LIMITS);
        expect(lines.length).toBe(LIMITS.lines + 1);
        expect(lines[LIMITS.lines]).toBe(`… ${MANY + 1 - LIMITS.lines} more lines left out; name a part`);
    });

    test("a long line is cut with its length", () => {
        expect(fittedTreeLines([textNode("x".repeat(MANY))], HINT, LIMITS)).toEqual([`${"x".repeat(LIMITS.lineCharacters)}… (${MANY} characters)`, "… long lines are cut; name a part"]);
    });
});
