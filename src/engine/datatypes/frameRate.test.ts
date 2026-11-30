import {describe, expect, test} from "../testing/harness";
import {FrameRate} from "./frameRate";

const WINDOW_MS = 500;

describe("FrameRate", () => {
    test("reads zero until the first window closes", () => {
        const rate = new FrameRate();

        expect(rate.addFrame(WINDOW_MS - 1, WINDOW_MS)).toBe(false);
        expect(rate.perSecond).toBe(0);
    });

    test("reports frames over the window's summed frame time, not the mean of per-frame rates", () => {
        const rate = new FrameRate();

        expect(rate.addFrame(100, WINDOW_MS)).toBe(false);
        expect(rate.addFrame(400, WINDOW_MS)).toBe(true);
        expect(rate.perSecond).toBe(4);
    });

    test("holds the reading until the next window closes, then starts afresh", () => {
        const rate = new FrameRate();
        rate.addFrame(WINDOW_MS, WINDOW_MS);

        expect(rate.addFrame(50, WINDOW_MS)).toBe(false);
        expect(rate.perSecond).toBe(2);
        expect(rate.addFrame(WINDOW_MS - 50, WINDOW_MS)).toBe(true);
        expect(rate.perSecond).toBe(4);
    });

    test("ignores frames that took no time", () => {
        const rate = new FrameRate();

        expect(rate.addFrame(0, 0)).toBe(false);
        expect(rate.addFrame(250, 0)).toBe(true);
        expect(rate.perSecond).toBe(4);
    });
});
