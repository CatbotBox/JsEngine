import {encodePng} from "../../../src/engine/assets/image/png";
import {nodeDeflate} from "../../../src/hosts/terminal";
import type {Shape} from "./shapes";

export type HexColor = `#${string}`;
export type Part = readonly [shape: Shape, color: HexColor];

export interface Frame {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
}

export interface DrawingStyle {
    readonly samplesAcross: number;
    readonly backdropPixelsPerUnit: number;
    readonly tilePixels: number;
    readonly tileLineUnits: number;
}

export const CLEAN_STYLE: DrawingStyle = {samplesAcross: 2, backdropPixelsPerUnit: 4, tilePixels: 64, tileLineUnits: 0.5};
export const PIXEL_ART_STYLE: DrawingStyle = {samplesAcross: 1, backdropPixelsPerUnit: 5 / 3, tilePixels: 16, tileLineUnits: 1};

const RGBA_CHANNELS = 4;
const COLOR_CHANNELS = 3;
const OPAQUE_ALPHA = 255;
const HEX_RADIX = 16;
const HEX_DIGITS_PER_CHANNEL = 2;
const HALF = 0.5;

function channelsOf(color: HexColor): readonly number[] {
    return Array.from({length: COLOR_CHANNELS}, (_, channel) => {
        const start = 1 + channel * HEX_DIGITS_PER_CHANNEL;
        return Number.parseInt(color.slice(start, start + HEX_DIGITS_PER_CHANNEL), HEX_RADIX);
    });
}

export function drawnPng(frame: Frame, pixelsPerUnit: number, samplesAcross: number, parts: readonly Part[]): Uint8Array {
    const width = Math.round(frame.width * pixelsPerUnit), height = Math.round(frame.height * pixelsPerUnit);
    const rgba = new Uint8Array(width * height * RGBA_CHANNELS).fill(OPAQUE_ALPHA);
    for (const [shape, color] of parts) {
        const channels = channelsOf(color);
        const firstX = Math.max(0, Math.floor((shape.left - frame.left) * pixelsPerUnit));
        const lastX = Math.min(width, Math.ceil((shape.right - frame.left) * pixelsPerUnit));
        const firstY = Math.max(0, Math.floor((shape.top - frame.top) * pixelsPerUnit));
        const lastY = Math.min(height, Math.ceil((shape.bottom - frame.top) * pixelsPerUnit));
        for (let y = firstY; y < lastY; y++) {
            for (let x = firstX; x < lastX; x++) {
                const coverage = coverageOf(shape, frame, x, y, pixelsPerUnit, samplesAcross), offset = (y * width + x) * RGBA_CHANNELS;
                channels.forEach((value, channel) => {
                    rgba[offset + channel] = Math.round(rgba[offset + channel] * (1 - coverage) + value * coverage);
                });
            }
        }
    }
    return encodePng(width, height, rgba, nodeDeflate);
}

function coverageOf(shape: Shape, frame: Frame, x: number, y: number, pixelsPerUnit: number, samplesAcross: number): number {
    let covered = 0;
    for (let row = 0; row < samplesAcross; row++) {
        for (let column = 0; column < samplesAcross; column++) {
            const sampleX = frame.left + (x + (column + HALF) / samplesAcross) / pixelsPerUnit;
            const sampleY = frame.top + (y + (row + HALF) / samplesAcross) / pixelsPerUnit;
            if (shape.covers(sampleX, sampleY)) covered++;
        }
    }
    return covered / (samplesAcross * samplesAcross);
}
