import {beforeEach, describe, expect, test} from "../testing/harness";
import {HostedWorldFrames} from "./hostedWorldFrames";
import type {HostedWorldPicture} from "./hostedWorldFrames";

const UNIT = {x: 8, y: 16};

let frames: HostedWorldFrames;
let log: string[];

function picture(name: string): HostedWorldPicture {
    return {frame: name, screenUnit: UNIT, firstShown: () => log.push(`shown ${name}`), release: () => log.push(`release ${name}`)};
}

beforeEach(() => {
    frames = new HostedWorldFrames();
    log = [];
});

describe("HostedWorldFrames", () => {
    test("a frame that was shown is released once the next one is shown, one that never was is released when it is replaced", () => {
        frames.receive(picture("a"));
        frames.frameShown();
        frames.frameShown();
        frames.receive(picture("b"));
        frames.receive(picture("c"));
        expect([frames.frame, frames.frameNumber, log]).toEqual(["c", 3, ["shown a", "release b"]]);
        frames.frameShown();
        expect(log).toEqual(["shown a", "release b", "release a", "shown c"]);
    });

    test("tells of new sizes only, and is hidden without one", () => {
        const sizes: unknown[] = [];
        expect(frames.hidden).toBe(true);
        const stop = frames.onResize(() => sizes.push(frames.size));
        frames.show(80, 25);
        frames.show(80, 25);
        frames.hide();
        stop();
        frames.show(1, 1);
        expect([sizes, frames.hidden]).toEqual([[{width: 80, height: 25}, {width: 0, height: 0}], false]);
    });

    test("closing releases every frame and listener, and later frames at once", () => {
        frames.onNewFrame(() => log.push("new"));
        frames.onResize(() => log.push("resized"));
        frames.receive(picture("a"));
        frames.frameShown();
        frames.receive(picture("b"));
        log.length = 0;
        frames.close();
        frames.show(80, 25);
        frames.receive(picture("c"));
        expect([log, frames.frame, frames.listenerCount, frames.hidden]).toEqual([["release a", "release b", "release c"], undefined, 0, true]);
    });
});
