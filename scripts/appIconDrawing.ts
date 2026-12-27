import {mkdirSync, writeFileSync} from "fs";
import {join, relative} from "path";
import {encodePng} from "../src/engine/assets/image/png";
import {nodeDeflate} from "../src/hosts/terminal";
import {encodeIcns, encodeIco, ICNS_PNG_TYPES_BY_SIZE_PX, ICO_MAX_DIMENSION_PX} from "./iconFiles";
import type {PngIconImage} from "./iconFiles";
import {APP_ICON_ICNS_FILE, APP_ICON_ICO_FILE, APP_ICON_MASKABLE_FILE, APP_ICON_PNG_FILE} from "../src/toolchain/build/windowBuild";
import {REPO_ROOT} from "../src/toolchain/repoPaths";

export type IconDrawing = (sizePx: number) => Uint8Array;

export interface AppIconArt {
    readonly icon: IconDrawing;
    readonly maskable: IconDrawing;
}

export interface AppIconFile {
    readonly name: string;
    readonly bytes: Uint8Array;
}

export const RGBA_CHANNELS = 4;
export const ALPHA = 3;
export const OPAQUE_ALPHA = 255;
export const PRIMARY_PNG_SIZE_PX = 512;
export const ICO_SIZES_PX: readonly number[] = [16, 32, 48, 64, 128, ICO_MAX_DIMENSION_PX];
export const ICNS_SIZES_PX: readonly number[] = [...ICNS_PNG_TYPES_BY_SIZE_PX.keys()];
export const LARGEST_ICON_SIZE_PX = Math.max(...ICNS_SIZES_PX);
export const MASKABLE_SAFE_DIAMETER_FRACTION = 0.8;

const CORNER_RADIUS_FRACTION = 0.18;
const CORNER_SUBSAMPLES_PER_AXIS = 4;
const HALF = 0.5;

function roundedSquareCoverage(x: number, y: number, sizePx: number): number {
    const radius = sizePx * CORNER_RADIUS_FRACTION;
    let inside = 0;
    for (let sy = 0; sy < CORNER_SUBSAMPLES_PER_AXIS; sy++) {
        for (let sx = 0; sx < CORNER_SUBSAMPLES_PER_AXIS; sx++) {
            const px = x + (sx + HALF) / CORNER_SUBSAMPLES_PER_AXIS;
            const py = y + (sy + HALF) / CORNER_SUBSAMPLES_PER_AXIS;
            const dx = Math.max(radius - px, px - (sizePx - radius), 0);
            const dy = Math.max(radius - py, py - (sizePx - radius), 0);
            if (dx * dx + dy * dy <= radius * radius) inside++;
        }
    }
    return inside / (CORNER_SUBSAMPLES_PER_AXIS * CORNER_SUBSAMPLES_PER_AXIS);
}

function withAlpha(rgba: Uint8Array, sizePx: number, alphaAt: (x: number, y: number) => number): Uint8Array {
    const result = rgba.slice();
    for (let y = 0; y < sizePx; y++) {
        for (let x = 0; x < sizePx; x++) result[(y * sizePx + x) * RGBA_CHANNELS + ALPHA] = alphaAt(x, y);
    }
    return result;
}

function pngImage(sizePx: number, rgba: Uint8Array): PngIconImage {
    return {sizePx, png: encodePng(sizePx, sizePx, rgba, nodeDeflate)};
}

export function appIconFiles({icon, maskable}: AppIconArt): readonly AppIconFile[] {
    const roundedBySize = new Map<number, PngIconImage>();
    const roundedOfSize = (sizePx: number): PngIconImage => {
        const cached = roundedBySize.get(sizePx);
        if (cached !== undefined) return cached;
        const rounded = pngImage(sizePx, withAlpha(icon(sizePx), sizePx, (x, y) => Math.round(OPAQUE_ALPHA * roundedSquareCoverage(x, y, sizePx))));
        roundedBySize.set(sizePx, rounded);
        return rounded;
    };
    return [
        {name: APP_ICON_PNG_FILE, bytes: roundedOfSize(PRIMARY_PNG_SIZE_PX).png},
        {name: APP_ICON_ICO_FILE, bytes: encodeIco(ICO_SIZES_PX.map(roundedOfSize))},
        {name: APP_ICON_ICNS_FILE, bytes: encodeIcns(ICNS_SIZES_PX.map(roundedOfSize))},
        {name: APP_ICON_MASKABLE_FILE, bytes: pngImage(PRIMARY_PNG_SIZE_PX, withAlpha(maskable(PRIMARY_PNG_SIZE_PX), PRIMARY_PNG_SIZE_PX, () => OPAQUE_ALPHA)).png},
    ];
}

export function writeAppIconFiles(art: AppIconArt, directory: string): void {
    mkdirSync(directory, {recursive: true});
    for (const {name, bytes} of appIconFiles(art)) {
        const path = join(directory, name);
        writeFileSync(path, bytes);
        console.log(`wrote ${relative(REPO_ROOT, path).replace(/\\/g, "/")} (${bytes.length} bytes)`);
    }
}
