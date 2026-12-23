import {describe, expect, test} from "../../engine/testing/harness";
import {ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorldFrame, ProjectWorldSurface} from "./projectWorldFrames";

const WIDTH = 40;
const HEIGHT = 12;
const WIDER = 41;
const TWO_FRAMES = 2;
const ONE_FRAME = 1;
const PIXEL_WIDTH = 2;
const PIXEL_HEIGHT = 1;
const RGBA_BYTES = 4;
const SCREEN_UNIT_PX = 8;
const CHANGED_BYTE = 255;

interface ReleasedFrames {
    readonly released: string[];

    frame(name: string): ProjectWorldFrame;
}

function pixelFrameNamed(name: string, released: string[], changedByteOrNone?: number): ProjectWorldFrame {
    const rgba = new Uint8ClampedArray(PIXEL_WIDTH * PIXEL_HEIGHT * RGBA_BYTES);
    if (changedByteOrNone !== undefined) rgba[changedByteOrNone] = CHANGED_BYTE;
    const frame = {widthPx: PIXEL_WIDTH, heightPx: PIXEL_HEIGHT, rgba, pixelsPerScreenUnitX: SCREEN_UNIT_PX, pixelsPerScreenUnitY: SCREEN_UNIT_PX};
    return {frame, release: () => released.push(name)};
}

function releasedFrames(): ReleasedFrames {
    const released: string[] = [];
    return {released, frame: name => ({frame: name, release: () => released.push(name)})};
}

describe("ProjectWorldFrames (the world view source the editor app fills from the project's worker)", () => {
    test("show and hide report a changed surface once, and nothing while it stays the same", () => {
        const frames = new ProjectWorldFrames("cells");
        const reported: ProjectWorldSurface[] = [];
        const stop = frames.onResize(surface => reported.push(surface));
        frames.show(WIDTH, HEIGHT);
        frames.show(WIDTH, HEIGHT);
        frames.show(WIDER, HEIGHT);
        frames.hide();
        frames.hide();
        expect(reported).toEqual([
            {kind: "cells", columns: WIDTH, rows: HEIGHT},
            {kind: "cells", columns: WIDER, rows: HEIGHT},
            {kind: "cells", columns: 0, rows: 0},
        ]);
        const reportedBeforeStopping = reported.length;
        stop();
        frames.show(WIDTH, HEIGHT);
        expect(reported.length).toBe(reportedBeforeStopping);
    });

    test("keeps the newest frame until a newer one replaces it, and releases replaced frames once the view has shown a frame", () => {
        const frames = new ProjectWorldFrames("pixels");
        const {released, frame} = releasedFrames();
        expect(frames.frame).toBeUndefined();
        frames.receive(frame("a"));
        frames.receive(frame("b"));
        expect(frames.frame).toBe("b");
        expect(frames.frameNumber).toBe(TWO_FRAMES);
        expect(released).toEqual([]);
        frames.frameShown();
        expect(released).toEqual(["a"]);
        frames.frameShown();
        expect(released).toEqual(["a"]);
        frames.receive(frame("c"));
        frames.clear();
        expect(released).toEqual(["a", "b", "c"]);
        expect(frames.frame).toBeUndefined();
    });

    test("a frame with the same pixels as the shown one is released at once, leaves the shown frame and its number as they were, and is not announced as new", () => {
        const frames = new ProjectWorldFrames("pixels");
        const released: string[] = [];
        let announced = 0;
        frames.onNewFrame(() => announced++);
        const first = pixelFrameNamed("a", released);
        frames.receive(first);
        frames.receive(pixelFrameNamed("same", released));
        expect([frames.frame, frames.frameNumber, released, announced]).toEqual([first.frame, ONE_FRAME, ["same"], ONE_FRAME]);
        frames.receive(pixelFrameNamed("changed", released, RGBA_BYTES));
        expect([frames.frameNumber, announced]).toEqual([TWO_FRAMES, TWO_FRAMES]);
        frames.frameShown();
        expect(released).toEqual(["same", "a"]);
    });
});
