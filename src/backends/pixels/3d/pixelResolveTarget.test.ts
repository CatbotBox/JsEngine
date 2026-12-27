import {describe, expect, test} from "../../../engine/testing/harness";
import {Color} from "../../../engine/rendering/color";
import {sumSamples} from "../../../engine/rendering/3d/software";
import type {SubsampleLayers} from "../../../engine/rendering/3d/software";
import {PixelFramebuffer} from "../pixelFramebuffer";
import {PixelResolveTarget} from "./pixelResolveTarget";

const BACKGROUND_RGB = Color.hex("#000000");
const INF = Number.POSITIVE_INFINITY;
const RED_RGB = Color.hex("#ff0000"), BLUE_RGB = Color.hex("#0000ff"), WHITE_RGB = Color.hex("#ffffff");
const NEAR = 1, MIDDLE = 2, FAR = 5;

function layers(width: number, height: number, supersampleX: number, supersampleY: number, depths: number[], colors: Color[]): SubsampleLayers {
    const depth = new Float32Array(depths), color = new Int32Array(colors), pixels = width * height;
    const sums = {nearestDepth: new Float32Array(pixels), redAndBlue: new Int32Array(pixels), greenAndUncovered: new Int32Array(pixels)};
    sumSamples(depth, color, sums.nearestDepth, sums.redAndBlue, sums.greenAndUncovered, width, supersampleX, supersampleY, 0, height * supersampleY);
    return {
        depth,
        color,
        sums,
        width,
        height,
        supersampleX,
        supersampleY,
        rowsPerCell: supersampleY,
        rasterWidth: width * supersampleX,
        rasterHeight: height * supersampleY,
        halfBlock: false,
    };
}

function framebuffer(widthPx: number, heightPx: number): PixelFramebuffer {
    const buffer = new PixelFramebuffer();
    buffer.beginFrame({widthPx, heightPx}, BACKGROUND_RGB, 1);
    return buffer;
}

describe("PixelResolveTarget", () => {
    test("box-filters the subsamples of a raster pixel and keeps the nearest depth", () => {
        const buffer = framebuffer(1, 1);
        const target = new PixelResolveTarget();
        target.begin(buffer, 1);
        target.composite(layers(1, 1, 2, 1, [MIDDLE, NEAR], [RED_RGB, BLUE_RGB]));
        expect(buffer.rgbAt(0, 0)).toBe(Color.hex("#800080"));
        expect(buffer.depthAt(0, 0)).toBe(NEAR);
    });

    test("blends uncovered subsamples with the colour already in the framebuffer", () => {
        const buffer = framebuffer(1, 1);
        buffer.writeRgb(0, FAR, BLUE_RGB);
        const target = new PixelResolveTarget();
        target.begin(buffer, 1);
        target.composite(layers(1, 1, 2, 2, [NEAR, INF, INF, INF], [WHITE_RGB, Color.BLACK, Color.BLACK, Color.BLACK]));
        expect(buffer.rgbAt(0, 0)).toBe(Color.hex("#4040ff"));
    });

    test("upscales each raster pixel to a block, clipped at the framebuffer edge", () => {
        const buffer = framebuffer(3, 3);
        const target = new PixelResolveTarget();
        target.begin(buffer, 2);
        target.composite(layers(2, 2, 1, 1, [NEAR, NEAR, NEAR, INF], [RED_RGB, BLUE_RGB, WHITE_RGB, Color.BLACK]));
        const rows = Array.from({length: 3}, (_, y) => Array.from({length: 3}, (_, x) => buffer.rgbAt(x, y)));
        expect(rows).toEqual([
            [RED_RGB, RED_RGB, BLUE_RGB],
            [RED_RGB, RED_RGB, BLUE_RGB],
            [WHITE_RGB, WHITE_RGB, BACKGROUND_RGB],
        ]);

        const narrow = framebuffer(3, 2);
        target.begin(narrow, 2);
        target.composite(layers(2, 1, 1, 1, [INF, NEAR], [Color.BLACK, RED_RGB]));
        expect(Array.from(narrow.depth)).toEqual([INF, INF, NEAR, INF, INF, NEAR]);
    });

    test("a block lets what stands in front of it through, pixel by pixel, and mixes its open samples with what is behind each pixel", () => {
        const buffer = framebuffer(2, 2), target = new PixelResolveTarget();
        buffer.markDrawn(0, 0, 2, 2);
        buffer.writeRgb(1, FAR, Color.hex("#204060"));
        buffer.writeRgb(2, NEAR, RED_RGB);
        target.begin(buffer, 2);
        target.composite(layers(1, 1, 2, 2, [MIDDLE, INF, INF, INF], [WHITE_RGB, Color.BLACK, Color.BLACK, Color.BLACK]));
        expect([0, 1].map(y => [0, 1].map(x => buffer.rgbAt(x, y)))).toEqual([[Color.hex("#404040"), Color.hex("#587088")], [RED_RGB, Color.hex("#404040")]]);
        expect([0, 1].map(y => [0, 1].map(x => buffer.depthAt(x, y)))).toEqual([[MIDDLE, MIDDLE], [NEAR, MIDDLE]]);
    });

    test("only the tiles it covers count as drawn, and the next frame clears every one of them", () => {
        const columns = 24, rows = 8, block = 2, buffer = framebuffer(columns * block, rows * block), target = new PixelResolveTarget();
        const isCovered = (cell: number): boolean => cell === 3 * columns + 7 || cell === 3 * columns + 8 || cell === 5 * columns + 1;
        const depths = Array.from({length: columns * rows}, (_, cell) => isCovered(cell) ? NEAR : INF);
        target.begin(buffer, block);
        target.composite(layers(columns, rows, 1, 1, depths, new Array(columns * rows).fill(RED_RGB)));
        expect(Array.from(buffer.drawnTiles.drawn)).toEqual([1, 1, 0]);
        expect(Array.from(buffer.depth, depth => depth === NEAR)).toEqual(Array.from(buffer.pixels, (_, i) => isCovered(Math.floor(i / buffer.widthPx / block) * columns + Math.floor(i % buffer.widthPx / block))));
        buffer.beginFrame({widthPx: buffer.widthPx, heightPx: buffer.heightPx}, BACKGROUND_RGB, 1);
        expect(new Set(buffer.pixels).size).toBe(1);
        expect(new Set(buffer.depth)).toEqual(new Set([INF]));
    });

    test("merges flushes: a later batch only wins where it is nearer or ties", () => {
        const buffer = framebuffer(2, 1);
        const target = new PixelResolveTarget();
        target.begin(buffer, 1);
        target.composite(layers(2, 1, 1, 1, [NEAR, FAR], [RED_RGB, RED_RGB]));
        target.composite(layers(2, 1, 1, 1, [MIDDLE, MIDDLE], [BLUE_RGB, BLUE_RGB]));
        expect([buffer.rgbAt(0, 0), buffer.rgbAt(1, 0)]).toEqual([RED_RGB, BLUE_RGB]);
        target.composite(layers(2, 1, 1, 1, [NEAR, INF], [WHITE_RGB, Color.BLACK]));
        expect([buffer.rgbAt(0, 0), buffer.rgbAt(1, 0)]).toEqual([WHITE_RGB, BLUE_RGB]);
    });
});
