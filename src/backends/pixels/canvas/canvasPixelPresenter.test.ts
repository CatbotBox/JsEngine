import {describe, expect, test} from "../../../engine/testing/harness";
import {RGBA_BYTES_PER_PIXEL} from "../pixelFrame";
import type {PixelFrame, PixelFrameArea} from "../pixelFrame";
import {CanvasPixelPresenter} from "./canvasPixelPresenter";
import type {CanvasPixelContext, PixelImageData} from "./canvasPixelPresenter";

const PIXELS_PER_UNIT_X = 8, PIXELS_PER_UNIT_Y = 16;
const WIDE = 4, TALL = 3;
const FIRST_SHADE = 10, SECOND_SHADE = 20, THIRD_SHADE = 30;
const TOP_LEFT_PIXEL: PixelFrameArea = {left: 0, top: 0, right: 1, bottom: 1};
const BOTTOM_RIGHT_PIXELS: PixelFrameArea = {left: 2, top: 1, right: 4, bottom: 3};

class RecordingContext implements CanvasPixelContext<PixelImageData> {
    public readonly created: {width: number, height: number}[] = [];
    public readonly puts: {image: PixelImageData, x: number, y: number, bytes: number[], dirty: number[]}[] = [];

    public createImageData(width: number, height: number): PixelImageData {
        this.created.push({width, height});
        return {width, height, data: new Uint8ClampedArray(width * height * RGBA_BYTES_PER_PIXEL)};
    }

    public putImageData(image: PixelImageData, x: number, y: number, ...dirty: number[]): void {
        this.puts.push({image, x, y, bytes: Array.from(image.data), dirty});
    }
}

function frame(widthPx: number, heightPx: number, firstByte: number): PixelFrame {
    const rgba = new Uint8ClampedArray(widthPx * heightPx * RGBA_BYTES_PER_PIXEL);
    rgba[0] = firstByte;
    return {widthPx, heightPx, rgba, pixelsPerScreenUnitX: PIXELS_PER_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_UNIT_Y};
}

function shadedFrame(shade: number, changedAreaOrNone?: PixelFrameArea): PixelFrame {
    const rgba = new Uint8ClampedArray(WIDE * TALL * RGBA_BYTES_PER_PIXEL).fill(shade);
    const whole = {widthPx: WIDE, heightPx: TALL, rgba, pixelsPerScreenUnitX: PIXELS_PER_UNIT_X, pixelsPerScreenUnitY: PIXELS_PER_UNIT_Y};
    return changedAreaOrNone === undefined ? whole : {...whole, changedArea: changedAreaOrNone};
}

function shadeAt(bytes: readonly number[], x: number, y: number): number {
    return bytes[(y * WIDE + x) * RGBA_BYTES_PER_PIXEL];
}

function presenterOn(width: number, height: number) {
    const canvas = {width, height};
    const context = new RecordingContext();
    return {canvas, context, presenter: new CanvasPixelPresenter({canvas, context})};
}

describe("CanvasPixelPresenter", () => {
    test("puts each frame's bytes at the canvas origin, reusing one image while the size holds", () => {
        const {context, presenter} = presenterOn(2, 1);
        presenter.present(frame(2, 1, 7));
        presenter.present(frame(2, 1, 9));
        expect(context.created).toEqual([{width: 2, height: 1}]);
        expect(context.puts.map(put => [put.x, put.y, put.bytes[0]])).toEqual([[0, 0, 7], [0, 0, 9]]);
        expect(context.puts[0].image).toBe(context.puts[1].image);
        presenter.present(frame(1, 1, 3));
        expect(context.created).toEqual([{width: 2, height: 1}, {width: 1, height: 1}]);
    });

    test("reports the canvas size and resizes the canvas, notifying listeners only on a change", () => {
        const {canvas, presenter} = presenterOn(4, 3);
        expect(presenter.size()).toEqual({widthPx: 4, heightPx: 3});
        let notified = 0;
        const stop = presenter.onResize(() => notified++);
        presenter.resize(4, 3);
        presenter.resize(10, 6);
        expect([canvas.width, canvas.height, notified]).toEqual([10, 6, 1]);
        stop();
        presenter.resize(1, 1);
        expect(notified).toBe(1);
    });

    test("an empty frame draws nothing", () => {
        const {context, presenter} = presenterOn(0, 0);
        presenter.present(frame(0, 0, 0));
        expect([context.created.length, context.puts.length]).toEqual([0, 0]);
    });

    test("a frame's changed area is copied and put alone, together with the areas of frames it skipped, and a resize puts the next frame whole", () => {
        const {context, presenter} = presenterOn(WIDE, TALL);
        presenter.present(shadedFrame(FIRST_SHADE));
        presenter.skip(shadedFrame(SECOND_SHADE, TOP_LEFT_PIXEL));
        presenter.present(shadedFrame(THIRD_SHADE, BOTTOM_RIGHT_PIXELS));
        const areaPut = context.puts[1];
        expect([areaPut.dirty, shadeAt(areaPut.bytes, 0, 0), shadeAt(areaPut.bytes, 1, 0), shadeAt(areaPut.bytes, 3, 2)]).toEqual([[0, 0, WIDE, TALL], THIRD_SHADE, THIRD_SHADE, THIRD_SHADE]);
        presenter.present(shadedFrame(FIRST_SHADE, TOP_LEFT_PIXEL));
        const pixelPut = context.puts[2];
        expect([pixelPut.dirty, shadeAt(pixelPut.bytes, 0, 0), shadeAt(pixelPut.bytes, 1, 0)]).toEqual([[0, 0, 1, 1], FIRST_SHADE, THIRD_SHADE]);
        presenter.resize(WIDE, TALL + 1);
        presenter.resize(WIDE, TALL);
        presenter.present(shadedFrame(SECOND_SHADE, TOP_LEFT_PIXEL));
        expect(context.puts[3].dirty).toEqual([]);
    });
});
