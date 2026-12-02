import {describe, expect, test} from "../../engine/testing/harness";
import {CELL_SCREEN_UNIT, ProjectWorldFrames} from "./projectWorldFrames";
import type {ProjectWorldFrame, ProjectWorldSurface} from "./projectWorldFrames";

const WIDTH = 40;
const HEIGHT = 12;
const WIDER = 41;
const TWO_FRAMES = 2;

interface ReleasedFrames {
    readonly released: string[];

    frame(name: string): ProjectWorldFrame;
}

function releasedFrames(): ReleasedFrames {
    const released: string[] = [];
    return {released, frame: name => ({frame: name, release: () => released.push(name)})};
}

describe("ProjectWorldFrames (the world view source the editor app fills from the project's worker)", () => {
    test("starts hidden with a surface of its backend's kind; gpu worlds render pixel surfaces", () => {
        expect(new ProjectWorldFrames("cells").surface).toEqual({kind: "cells", columns: 0, rows: 0});
        expect(new ProjectWorldFrames("pixels").surface).toEqual({kind: "pixels", widthPx: 0, heightPx: 0});
        expect(new ProjectWorldFrames("gpu").surface).toEqual({kind: "pixels", widthPx: 0, heightPx: 0});
    });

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

    test("the screen unit is one cell on cells, and the shown frame's on pixels and gpu (none before the first frame)", () => {
        expect(new ProjectWorldFrames("cells").screenUnit).toEqual(CELL_SCREEN_UNIT);
        const frames = new ProjectWorldFrames("gpu");
        expect(frames.screenUnit).toBeUndefined();
        frames.receive({frame: "a", screenUnit: {x: 2, y: 4}, release: () => undefined});
        expect(frames.screenUnit).toEqual({x: 2, y: 4});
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
});
