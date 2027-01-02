import {describe, expect, test} from "../../testing/harness";
import {CodeEditing} from "./codeEditing";
import {matchAfter, matchBefore, searchMatches} from "./codeSearch";

const ANY_CASE = {text: "ab", matchesCase: false};

describe("searchMatches", () => {
    test("finds text in any case, or only in the same case", () => {
        expect(searchMatches("ab AB", ANY_CASE)).toEqual([{start: 0, end: 2}, {start: 3, end: 5}]);
        expect(searchMatches("ab AB", {text: "AB", matchesCase: true})).toEqual([{start: 3, end: 5}]);
    });

    test("counts characters, not their halves", () => {
        expect(searchMatches("😀ab", ANY_CASE)).toEqual([{start: 1, end: 3}]);
    });

    test("finds nothing for an empty text", () => {
        expect(searchMatches("ab", {text: "", matchesCase: false})).toEqual([]);
    });

    test("goes round at both ends", () => {
        const matches = searchMatches("ab ab", ANY_CASE);
        expect(matchAfter(matches, 4)).toEqual({start: 0, end: 2});
        expect(matchBefore(matches, 1)).toEqual({start: 3, end: 5});
    });

    test("replacing every match is one step to undo", () => {
        const editing = new CodeEditing();
        editing.reset("ab ab");
        editing.replaceRanges(searchMatches(editing.text, ANY_CASE), "xyz");
        expect(editing.text).toBe("xyz xyz");
        editing.undo();
        expect(editing.text).toBe("ab ab");
    });
});
