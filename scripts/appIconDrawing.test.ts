import {Color} from "../src/engine/rendering";
import {readFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../src/engine/testing/harness";
import {inflate} from "../src/engine/assets/image/inflate";
import {decodePng} from "../src/engine/assets/image/png";
import type {DecodedImage} from "../src/engine/assets/image/decodedImage";
import {
    ALPHA,
    appIconFiles,
    ICNS_SIZES_PX,
    ICO_SIZES_PX,
    MASKABLE_SAFE_DIAMETER_FRACTION,
    OPAQUE_ALPHA,
    PRIMARY_PNG_SIZE_PX,
    RGBA_CHANNELS,
} from "./appIconDrawing";
import type {IconDrawing} from "./appIconDrawing";
import {cellMotifIcon} from "./cellMotifIcon";
import {downsampledIcon} from "./downsampledIcon";
import {
    ICNS_ENTRY_HEADER_BYTES,
    ICNS_ENTRY_LENGTH_OFFSET,
    ICNS_HEADER_BYTES,
    ICO_COUNT_OFFSET,
    ICO_DIRECTORY_ENTRY_BYTES,
    ICO_ENTRY_BYTES_OFFSET,
    ICO_ENTRY_IMAGE_OFFSET_OFFSET,
    ICO_HEADER_BYTES,
} from "./iconFiles";
import {APP_ICON_DIRECTORY, APP_ICON_ICNS_FILE, APP_ICON_ICO_FILE, APP_ICON_MASKABLE_FILE, APP_ICON_PNG_FILE, PROJECT_ICON_FOLDER} from "../src/toolchain/build/projectIcon";
import {REPO_ROOT} from "../src/toolchain/repoPaths";

const LITTLE_ENDIAN = true;
const FILL_BYTE = 90;
const CLEAR_ALPHA = 0;
const HALF = 0.5;
const MOTIF_CELLS = 16;
const MOTIF_RED = 255;
const PROJECTS_WITH_ICON = ["swarm", "tanks", "marble", "shopkeeper"];
const ICON_FOLDERS = [APP_ICON_DIRECTORY, ...PROJECTS_WITH_ICON.map(project => join(REPO_ROOT, "demo", project, PROJECT_ICON_FOLDER))];

const translucentFill: IconDrawing = sizePx => new Uint8Array(sizePx * sizePx * RGBA_CHANNELS).fill(FILL_BYTE);

function decoded(png: Uint8Array): DecodedImage {
    return decodePng(png, {inflate});
}

function viewOf(bytes: Uint8Array): DataView {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function pngsOfIco(ico: Uint8Array): readonly DecodedImage[] {
    const view = viewOf(ico);
    return Array.from({length: view.getUint16(ICO_COUNT_OFFSET, LITTLE_ENDIAN)}, (_, index) => {
        const entry = ICO_HEADER_BYTES + index * ICO_DIRECTORY_ENTRY_BYTES, offset = view.getUint32(entry + ICO_ENTRY_IMAGE_OFFSET_OFFSET, LITTLE_ENDIAN);
        return decoded(ico.slice(offset, offset + view.getUint32(entry + ICO_ENTRY_BYTES_OFFSET, LITTLE_ENDIAN)));
    });
}

function pngsOfIcns(icns: Uint8Array): readonly DecodedImage[] {
    const view = viewOf(icns), images: DecodedImage[] = [];
    for (let entry = ICNS_HEADER_BYTES; entry < icns.length; entry += view.getUint32(entry + ICNS_ENTRY_LENGTH_OFFSET)) {
        images.push(decoded(icns.slice(entry + ICNS_ENTRY_HEADER_BYTES, entry + view.getUint32(entry + ICNS_ENTRY_LENGTH_OFFSET))));
    }
    return images;
}

function sizesOf(images: readonly DecodedImage[]): readonly (readonly [number, number])[] {
    return images.map(({width, height}) => [width, height] as const);
}

function squares(sizesPx: readonly number[]): readonly (readonly [number, number])[] {
    return sizesPx.map(sizePx => [sizePx, sizePx] as const);
}

function alphaAt({width, rgba}: DecodedImage, x: number, y: number): number {
    return rgba[(y * width + x) * RGBA_CHANNELS + ALPHA];
}

function cornerAlphas(image: DecodedImage): readonly number[] {
    const last = image.width - 1;
    return [alphaAt(image, 0, 0), alphaAt(image, last, 0), alphaAt(image, 0, last), alphaAt(image, last, last)];
}

function isOpaque({rgba}: DecodedImage): boolean {
    for (let at = ALPHA; at < rgba.length; at += RGBA_CHANNELS) if (rgba[at] !== OPAQUE_ALPHA) return false;
    return true;
}

function expectIconFolder(bytesOf: (fileName: string) => Uint8Array): void {
    const icon = decoded(bytesOf(APP_ICON_PNG_FILE)), maskable = decoded(bytesOf(APP_ICON_MASKABLE_FILE)), rounded = [icon, ...pngsOfIco(bytesOf(APP_ICON_ICO_FILE)), ...pngsOfIcns(bytesOf(APP_ICON_ICNS_FILE))];
    expect(sizesOf(rounded)).toEqual(squares([PRIMARY_PNG_SIZE_PX, ...ICO_SIZES_PX, ...ICNS_SIZES_PX]));
    for (const image of rounded) {
        expect(cornerAlphas(image).every(alpha => alpha < OPAQUE_ALPHA)).toBe(true);
        expect(alphaAt(image, image.width * HALF, image.height * HALF)).toBe(OPAQUE_ALPHA);
    }
    expect(cornerAlphas(icon)).toEqual([CLEAR_ALPHA, CLEAR_ALPHA, CLEAR_ALPHA, CLEAR_ALPHA]);
    expect(sizesOf([maskable])).toEqual(squares([PRIMARY_PNG_SIZE_PX]));
    expect(isOpaque(maskable)).toBe(true);
}

describe("app icon files", () => {
    test("any drawing gets rounded transparent corners in every normal size and an opaque square maskable picture", () => {
        const files = new Map(appIconFiles({icon: translucentFill, maskable: translucentFill}).map(({name, bytes}) => [name, bytes]));
        expectIconFolder(fileName => files.get(fileName)!);
    });

    test("a cell motif keeps to the circle in the maskable picture and its background reaches the edges", () => {
        const row = "#".repeat(MOTIF_CELLS), sizePx = PRIMARY_PNG_SIZE_PX, rgba = cellMotifIcon({rows: Array.from(row, () => row), colors: {"#": Color.rgb(MOTIF_RED, 0, 0)}}).maskable(sizePx);
        let furthestPx = 0;
        for (let y = 0; y < sizePx; y++) {
            for (let x = 0; x < sizePx; x++) if (rgba[(y * sizePx + x) * RGBA_CHANNELS] === MOTIF_RED) furthestPx = Math.max(furthestPx, Math.hypot(x + HALF - sizePx * HALF, y + HALF - sizePx * HALF));
        }
        expect(furthestPx).toBeGreaterThan(0);
        expect(furthestPx).toBeLessThan(sizePx * MASKABLE_SAFE_DIAMETER_FRACTION * HALF);
    });

    test("a large picture is drawn once and averaged down to each size", () => {
        let drawings = 0;
        const drawing = downsampledIcon(() => {
            drawings++;
            return {sizePx: 2, rgba: Uint8Array.from([0, 0, 0, OPAQUE_ALPHA, 100, 0, 0, OPAQUE_ALPHA, 0, 0, 0, OPAQUE_ALPHA, 100, 0, 0, OPAQUE_ALPHA])};
        });
        expect([...drawing(1)]).toEqual([50, 0, 0, OPAQUE_ALPHA]);
        expect(drawing(2).length).toBe(2 * 2 * RGBA_CHANNELS);
        expect(drawings).toBe(1);
    });

    for (const folder of ICON_FOLDERS) {
        test(`${folder.slice(REPO_ROOT.length)} has the four icon files in the right sizes`, () => {
            expectIconFolder(fileName => new Uint8Array(readFileSync(join(folder, fileName))));
        });
    }
});
