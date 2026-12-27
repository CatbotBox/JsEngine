import type {Color} from "../../engine/rendering/color";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";

export interface SquareImage {
    readonly sizePx: number;
    readonly rgba: Uint8Array;
}

interface SourceSpan {
    readonly first: number;
    readonly shares: readonly number[];
}

const RGBA_CHANNELS = 4;
const RGB_CHANNELS = 3;
const ALPHA = 3;
const OPAQUE_ALPHA = 255;
const HALF = 0.5;

function sourceSpans(sourceSizePx: number, sizePx: number): SourceSpan[] {
    return Array.from({length: sizePx}, (_, index) => {
        const start = index * sourceSizePx / sizePx, end = (index + 1) * sourceSizePx / sizePx;
        const first = Math.floor(start), afterLast = Math.min(sourceSizePx, Math.ceil(end));
        const shares = Array.from({length: afterLast - first}, (_, offset) => (Math.min(end, first + offset + 1) - Math.max(start, first + offset)) / (end - start));
        return {first, shares};
    });
}

function premultiplied({rgba}: SquareImage): Float64Array {
    const values = new Float64Array(rgba.length);
    for (let pixel = 0; pixel < rgba.length; pixel += RGBA_CHANNELS) {
        const alpha = rgba[pixel + ALPHA];
        for (let channel = 0; channel < RGB_CHANNELS; channel++) values[pixel + channel] = rgba[pixel + channel] * alpha / OPAQUE_ALPHA;
        values[pixel + ALPHA] = alpha;
    }
    return values;
}

function straightAlpha(values: Float64Array): Uint8Array {
    const rgba = new Uint8Array(values.length);
    for (let pixel = 0; pixel < values.length; pixel += RGBA_CHANNELS) {
        const alpha = Math.round(values[pixel + ALPHA]);
        if (alpha === 0) continue;
        for (let channel = 0; channel < RGB_CHANNELS; channel++) rgba[pixel + channel] = Math.min(OPAQUE_ALPHA, Math.round(values[pixel + channel] * OPAQUE_ALPHA / values[pixel + ALPHA]));
        rgba[pixel + ALPHA] = alpha;
    }
    return rgba;
}

function averagedAcrossRowsThenTurned(values: Float64Array, sourceSizePx: number, rows: number, spans: readonly SourceSpan[]): Float64Array {
    const turned = new Float64Array(spans.length * rows * RGBA_CHANNELS);
    for (let row = 0; row < rows; row++) {
        for (let column = 0; column < spans.length; column++) {
            const {first, shares} = spans[column];
            const target = (column * rows + row) * RGBA_CHANNELS;
            for (let offset = 0; offset < shares.length; offset++) {
                const source = (row * sourceSizePx + first + offset) * RGBA_CHANNELS;
                for (let channel = 0; channel < RGBA_CHANNELS; channel++) turned[target + channel] += values[source + channel] * shares[offset];
            }
        }
    }
    return turned;
}

export function resizedSquare(image: SquareImage, sizePx: number): SquareImage {
    if (sizePx === image.sizePx) return image;
    const spans = sourceSpans(image.sizePx, sizePx);
    const narrowed = averagedAcrossRowsThenTurned(premultiplied(image), image.sizePx, image.sizePx, spans);
    return {sizePx, rgba: straightAlpha(averagedAcrossRowsThenTurned(narrowed, image.sizePx, sizePx, spans))};
}

export function centredOnSquare(image: SquareImage, sizePx: number, backgroundColor: Color): SquareImage {
    const background = [backgroundColor >> RED_SHIFT & CHANNEL_MASK, backgroundColor >> GREEN_SHIFT & CHANNEL_MASK, backgroundColor & CHANNEL_MASK];
    const rgba = new Uint8Array(sizePx * sizePx * RGBA_CHANNELS).fill(OPAQUE_ALPHA);
    for (let pixel = 0; pixel < rgba.length; pixel += RGBA_CHANNELS) {
        for (let channel = 0; channel < RGB_CHANNELS; channel++) rgba[pixel + channel] = background[channel];
    }
    const margin = Math.floor((sizePx - image.sizePx) * HALF);
    for (let y = 0; y < image.sizePx; y++) {
        for (let x = 0; x < image.sizePx; x++) {
            const source = (y * image.sizePx + x) * RGBA_CHANNELS;
            const target = ((y + margin) * sizePx + x + margin) * RGBA_CHANNELS;
            const cover = image.rgba[source + ALPHA] / OPAQUE_ALPHA;
            for (let channel = 0; channel < RGB_CHANNELS; channel++) rgba[target + channel] = Math.round(image.rgba[source + channel] * cover + background[channel] * (1 - cover));
        }
    }
    return {sizePx, rgba};
}

export function onOpaqueBackground(image: SquareImage, backgroundColor: Color): SquareImage {
    return centredOnSquare(image, image.sizePx, backgroundColor);
}
