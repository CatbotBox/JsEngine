import {describe, expect, test} from "../../engine/testing/harness";
import {PixelFrameBufferPool} from "./pixelFrameBufferPool";
import {pixelFrame} from "./worldWorkerTestFixtures";

const CAPACITY = 2;
const STALE_BYTE = 200;

describe("PixelFrameBufferPool", () => {
    test("an empty pool copies only the frame's own bytes into a fresh buffer of exactly that size", () => {
        const frame = pixelFrame(4, 2), larger = new Uint8ClampedArray(2 * frame.rgba.length);
        larger.set(frame.rgba);
        const copy = new PixelFrameBufferPool(CAPACITY).copy({...frame, rgba: larger.subarray(0, frame.rgba.length)});
        expect(copy).toEqual(frame);
        expect([copy.rgba.buffer === larger.buffer, copy.rgba.buffer.byteLength]).toEqual([false, frame.rgba.length]);
    });

    test("a returned buffer of the frame's size is reused once, overwritten with the new frame", () => {
        const pool = new PixelFrameBufferPool(CAPACITY), frame = pixelFrame(4, 2), returned = new Uint8ClampedArray(frame.rgba.length).fill(STALE_BYTE).buffer;
        pool.give(returned);
        const copy = pool.copy(frame);
        expect([copy.rgba.buffer === returned, copy]).toEqual([true, frame]);
        expect(pool.copy(frame).rgba.buffer).not.toBe(returned);
    });

    test("a frame of another size drops the buffers that no longer fit", () => {
        const pool = new PixelFrameBufferPool(CAPACITY), larger = pixelFrame(8, 4);
        pool.give(new ArrayBuffer(8));
        expect([pool.copy(larger), pool.pooledCount]).toEqual([larger, 0]);
    });

    test("keeps at most its capacity, dropping the oldest, and ignores detached buffers", () => {
        const pool = new PixelFrameBufferPool(CAPACITY), [first, second, third] = [1, 2, 3].map(() => new ArrayBuffer(16));
        for (const buffer of [first, second, third, new ArrayBuffer(0)]) pool.give(buffer);
        expect([pool.take(16) === second, pool.take(16) === third, pool.take(16)]).toEqual([true, true, undefined]);
    });
});
