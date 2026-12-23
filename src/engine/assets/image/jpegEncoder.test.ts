import {describe, expect, test} from "../../testing/harness";
import {decodeJpeg} from "./jpeg";
import {encodeJpeg} from "./jpegEncoder";
import type {JpegEncodeOptions} from "./jpegEncoder";

const WIDTH = 45;
const HEIGHT = 35;
const RGBA_BYTES = 4;
const CHANNEL_MAX = 255;
const MIDDLE_BLUE = 128;

function gradient(): Uint8Array {
    const rgba = new Uint8Array(WIDTH * HEIGHT * RGBA_BYTES);
    for (let pixel = 0; pixel < WIDTH * HEIGHT; pixel++) {
        const red = Math.round((pixel % WIDTH) * CHANNEL_MAX / (WIDTH - 1)), green = Math.round(Math.floor(pixel / WIDTH) * CHANNEL_MAX / (HEIGHT - 1));
        rgba.set([red, green, MIDDLE_BLUE, CHANNEL_MAX], pixel * RGBA_BYTES);
    }
    return rgba;
}

function largestError(source: Uint8Array, options?: JpegEncodeOptions): number {
    const decoded = decodeJpeg(encodeJpeg(WIDTH, HEIGHT, source, options));
    expect([decoded.width, decoded.height]).toEqual([WIDTH, HEIGHT]);
    return source.reduce((largest, value, at) => Math.max(largest, Math.abs(value - decoded.rgba[at])), 0);
}

describe("encodeJpeg", () => {
    const colours = gradient();

    test("the decoder reads an encoded picture back within a small error, with and without halved colour and restarts", () => {
        const cases: ReadonlyArray<JpegEncodeOptions | undefined> = [undefined, {chromaSubsampling: "4:2:0"}, {restartInterval: 2}, {chromaSubsampling: "4:2:0", restartInterval: 1}];
        for (const options of cases) expect(largestError(colours, options)).toBeLessThan(16);
    });

    test("a higher quality keeps more of the picture and takes more bytes", () => {
        expect(largestError(colours, {quality: 100})).toBeLessThan(5);
        expect(encodeJpeg(WIDTH, HEIGHT, colours, {quality: 100}).length > encodeJpeg(WIDTH, HEIGHT, colours, {quality: 30}).length).toBe(true);
    });

    test("greyscale keeps only the brightness", () => {
        const {rgba} = decodeJpeg(encodeJpeg(WIDTH, HEIGHT, colours, {greyscale: true, quality: 100}));
        for (let at = 0; at < rgba.length; at += RGBA_BYTES) expect([rgba[at + 1], rgba[at + 2]]).toEqual([rgba[at], rgba[at]]);
    });
});
