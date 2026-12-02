import {describe, expect, test} from "../../testing/harness";
import {PREFIX_SEARCH_RANK, rankedSearchIndices, searchNeedle, searchRank, SUBSEQUENCE_SEARCH_RANK, SUBSTRING_SEARCH_RANK, WORD_START_SEARCH_RANK} from "./searchRanking";

const LABELS = ["Sprite Renderer", "Box Collider", "Sphere Collider", "Audio Source", "Spot Light"];
const GROUPS = ["Rendering", "Physics", "Physics", "Audio", "Lighting"];

function ranked(query: string): string[] {
    return rankedSearchIndices(searchNeedle(query), LABELS.length, index => LABELS[index], index => `${GROUPS[index]}: ${LABELS[index]}`).map(index => LABELS[index]);
}

describe("search ranking", () => {
    test("a label prefix ranks before word starts, substrings and scattered letters", () => {
        expect(searchRank("sp", "Sprite", "Rendering: Sprite")).toBe(PREFIX_SEARCH_RANK);
        expect(searchRank("coll", "Box Collider", "Physics: Box Collider")).toBe(WORD_START_SEARCH_RANK);
        expect(searchRank("llid", "Box Collider", "Physics: Box Collider")).toBe(SUBSTRING_SEARCH_RANK);
        expect(searchRank("bxc", "Box Collider", "Physics: Box Collider")).toBe(SUBSEQUENCE_SEARCH_RANK);
        expect(searchRank("zz", "Box Collider", "Physics: Box Collider")).toBeUndefined();
    });

    test("ranked indices keep the original order within a rank and drop entries that do not match", () => {
        expect(ranked("s")).toEqual(["Sprite Renderer", "Sphere Collider", "Spot Light", "Audio Source", "Box Collider"]);
        expect(ranked("physics collider")).toEqual(["Box Collider", "Sphere Collider"]);
        expect(ranked("light")).toEqual(["Spot Light"]);
    });

    test("an empty or blank query lists every entry in order, and case is ignored", () => {
        expect(ranked("   ")).toEqual(LABELS);
        expect(ranked("AUDIO")).toEqual(["Audio Source"]);
    });
});
