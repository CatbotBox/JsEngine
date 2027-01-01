import {mkdirSync, writeFileSync} from "fs";
import {join} from "path";
import {describe, expect, test} from "../../engine/testing/harness";
import {encodePng} from "../../engine/assets/image/png";
import type {DecodedImage} from "../../engine/assets/image/decodedImage";
import {nodeDeflate, nodePlatform} from "../../hosts/terminal";
import {DISK_FILE_SYSTEM} from "../files/diskFileSystem";
import {ProjectFixture} from "../testing/projectFixture";
import {homeScreenIconFiles} from "./homeScreenIcons";

type Rgba = readonly [number, number, number, number];
type IconSources = Readonly<Record<string, Uint8Array>>;

const RED: Rgba = [255, 0, 0, 255], BLUE: Rgba = [0, 0, 255, 255], HALF_RED: Rgba = [255, 0, 0, 128], BACKGROUND: Rgba = [5, 7, 11, 255];
const ICON = "icon/icon.png", MASKABLE = "icon/icon-maskable.png";
const SIZES_PX: Readonly<Record<string, number>> = {
    "app-icons/any-192.png": 192,
    "app-icons/any-512.png": 512,
    "app-icons/maskable-512.png": 512,
    "app-icons/apple-touch-180.png": 180,
};
const OPAQUE_ICONS = ["app-icons/maskable-512.png", "app-icons/apple-touch-180.png"];
const DERIVED_EDGE_PX = 77;

function filledPng(width: number, height: number, color: Rgba): Uint8Array {
    return encodePng(width, height, new Uint8Array(Array.from({length: width * height}, () => color).flat()), nodeDeflate);
}

function iconsOf(files: IconSources): Map<string, DecodedImage> {
    const project = new ProjectFixture();
    try {
        for (const [path, bytes] of Object.entries(files)) {
            mkdirSync(join(project.folder, "icon"), {recursive: true});
            writeFileSync(join(project.folder, path), bytes);
        }
        return new Map(homeScreenIconFiles(project.folder, {fileSystem: DISK_FILE_SYSTEM, inflate: nodePlatform().inflate}).map(({file, image: {sizePx, rgba}}) => [file, {width: sizePx, height: sizePx, rgba}]));
    } finally {
        project.dispose();
    }
}

function pixelAt({width, rgba}: DecodedImage, x: number, y: number): number[] {
    return [...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
}

function isOpaque({rgba}: DecodedImage): boolean {
    return rgba.every((value, index) => index % 4 !== 3 || value === 255);
}

describe("home screen icons", () => {
    test("have their sizes from a source of any size, and the maskable and Apple ones are opaque", () => {
        const sources: readonly IconSources[] = [{}, {[ICON]: filledPng(700, 700, HALF_RED)}, {[ICON]: filledPng(31, 31, HALF_RED), [MASKABLE]: filledPng(45, 45, HALF_RED)}];
        for (const files of sources) {
            const icons = iconsOf(files);
            expect(Object.fromEntries([...icons].map(([file, {width}]) => [file, width]))).toEqual(SIZES_PX);
            expect([...icons.values()].every(({width, height}) => width === height)).toBe(true);
            expect(OPAQUE_ICONS.map(file => isOpaque(icons.get(file)!))).toEqual([true, true]);
        }
    });

    test("a project's icon without a maskable one is drawn at 70% in the middle of the background colour", () => {
        const icons = iconsOf({[ICON]: filledPng(64, 64, RED)}), maskable = icons.get("app-icons/maskable-512.png")!;
        const lastDrawn = DERIVED_EDGE_PX + 357;
        expect([[0, 0], [DERIVED_EDGE_PX - 1, 256], [DERIVED_EDGE_PX, DERIVED_EDGE_PX], [lastDrawn, lastDrawn], [lastDrawn + 1, 256], [511, 511]].map(([x, y]) => pixelAt(maskable, x, y)))
            .toEqual([BACKGROUND, BACKGROUND, RED, RED, BACKGROUND, BACKGROUND].map(color => [...color]));
        const touch = icons.get("app-icons/apple-touch-180.png")!;
        expect([pixelAt(touch, 0, 0), pixelAt(touch, 90, 90)]).toEqual([[...BACKGROUND], [...RED]]);
        expect(pixelAt(icons.get("app-icons/any-192.png")!, 0, 0)).toEqual([...RED]);
    });

    test("a project's maskable icon fills the maskable and Apple ones", () => {
        const icons = iconsOf({[ICON]: filledPng(64, 64, RED), [MASKABLE]: filledPng(64, 64, BLUE)});
        expect([...icons.values()].map(icon => pixelAt(icon, 0, 0))).toEqual([RED, RED, BLUE, BLUE].map(color => [...color]));
    });

    test("an icon that is not square or not a PNG is an error that names its file", () => {
        expect(() => iconsOf({[ICON]: filledPng(64, 32, RED)})).toThrow(/icon\/icon\.png cannot be a home screen icon: it is 64 x 32 px/);
        expect(() => iconsOf({[ICON]: filledPng(64, 64, RED), [MASKABLE]: filledPng(32, 64, RED)})).toThrow(/icon\/icon-maskable\.png .*32 x 64 px/);
        expect(() => iconsOf({[ICON]: new Uint8Array([1, 2, 3])})).toThrow(/icon\/icon\.png cannot be a home screen icon/);
    });
});
