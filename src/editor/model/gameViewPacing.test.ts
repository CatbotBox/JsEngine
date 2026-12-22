import {describe, expect, test} from "../../engine/testing/harness";
import {GameViewPacing, gameViewPacingText, sampledFramesOf} from "./gameViewPacing";

const NO_WARMUP = 0;
const FRAME_MS = 10;

describe("game view pacing", () => {
    test("counts the editor frames that show the same game frame as the frame before them, after the warmup", () => {
        const pacing = new GameViewPacing(4, 2);
        const shown = [1, 2, 3, 3, 6, 6];
        const reports = shown.map((shownFrameNumber, index) => pacing.sample({shownFrameNumber, atMs: index * FRAME_MS}));
        expect(reports.slice(0, -1).every(report => report === undefined)).toBe(true);
        expect(reports.at(-1)).toEqual({
            editorFrames: 4,
            repeatedFrames: 2,
            gameFramesShown: 2,
            gameFramesArrived: 3,
            editorFramesPerSecond: 100,
            gameFramesArrivedPerSecond: 100,
        });
        expect(pacing.reported).toBe(true);
        expect(pacing.sample({shownFrameNumber: 7, atMs: 100})).toBeUndefined();
    });

    test("the first sample only sets the frame the next one is compared with", () => {
        const pacing = new GameViewPacing(1, NO_WARMUP);
        expect(pacing.sample({shownFrameNumber: 5, atMs: 0})).toBeUndefined();
        expect(pacing.sample({shownFrameNumber: 5, atMs: FRAME_MS})?.repeatedFrames).toBe(1);
    });

    test("the frame count is read from a positive whole number", () => {
        expect(sampledFramesOf(" 600 ")).toBe(600);
        expect(sampledFramesOf("0")).toBeUndefined();
        expect(sampledFramesOf("12.5")).toBeUndefined();
        expect(sampledFramesOf(undefined)).toBeUndefined();
    });

    test("the report reads as one line", () => {
        expect(gameViewPacingText({editorFrames: 600, repeatedFrames: 12, gameFramesShown: 588, gameFramesArrived: 590, editorFramesPerSecond: 60, gameFramesArrivedPerSecond: 59.5}))
            .toBe("Game view pacing: 12 of 600 editor frames repeated the previous game frame (60 editor frames/s, 59.5 game frames/s arrived, 588 shown)");
    });
});
