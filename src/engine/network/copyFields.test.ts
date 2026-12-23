import {describe, expect, test} from "../testing/harness";
import {copyFields} from "./copyFields";

describe("copyFields", () => {
    test("copies the named fields and says whether one differed", () => {
        const state = {score: 5, wave: 2, secret: "seed"}, board = {score: 0, wave: 2, secret: ""}, shown = ["score", "wave"] as const;
        expect([copyFields(state, board, shown), board, copyFields(state, board, shown)]).toEqual([true, {score: 5, wave: 2, secret: ""}, false]);
    });
});
