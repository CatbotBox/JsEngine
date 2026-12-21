import {describe, expect, test} from "../../../engine/testing/harness";
import {UiGpuAtlasMirror} from "../testing/uiGpuAtlasMirror";
import {highHalf, lowHalf} from "../testing/uiGpuReferenceRaster";
import {UI_GLYPH_ATLAS_FIRST_SIDE_PX, UI_GLYPH_ATLAS_LAST_SIDE_PX, UI_GLYPH_BLANK, UI_GLYPH_NO_ROOM, UI_GLYPH_PADDING_PX, UiGlyphAtlas} from "./uiGlyphAtlas";

const SMALL_SIDE_PX = 16, GROWN_SIDE_PX = 32;
const CELL_WIDTH_PX = 3, CELL_HEIGHT_PX = 4;
const TALL_HEIGHT_PX = 9;
const SHORT_HEIGHT_PX = 2;
const CODE_A = 97, CODE_B = 98, CODE_C = 99;
const CELL_SIZE_KEY = 1, OTHER_SIZE_KEY = 2;
const NO_BYTES = 0;
const EMPTY = 0;
const ONE_EVICTION = 1;
const FIRST_SEED = 0;
const PADDED_CELL_WIDTH_PX = CELL_WIDTH_PX + UI_GLYPH_PADDING_PX;
const PADDED_CELL_HEIGHT_PX = CELL_HEIGHT_PX + UI_GLYPH_PADDING_PX;
const CELLS_PER_SMALL_ROW = Math.floor(SMALL_SIDE_PX / PADDED_CELL_WIDTH_PX);
const CELLS_IN_SMALL_ATLAS = CELLS_PER_SMALL_ROW * Math.floor(SMALL_SIDE_PX / PADDED_CELL_HEIGHT_PX);

const CELL_SET = {name: "cells"};
const OTHER_SET = {name: "other cells"};

function maskOf(widthPx: number, heightPx: number, seed: number): Uint8Array {
    return Uint8Array.from({length: widthPx * heightPx}, (_, index) => (seed * 31 + index * 17) % 255 + 1);
}

function originOf(origin: number): [number, number] {
    return [lowHalf(origin), highHalf(origin)];
}

function texelsAt(mirror: UiGpuAtlasMirror, origin: number, widthPx: number, heightPx: number): number[] {
    const [left, top] = originOf(origin), texels: number[] = [];
    for (let row = 0; row < heightPx; row++) texels.push(...mirror.texels.subarray((top + row) * mirror.sidePx + left, (top + row) * mirror.sidePx + left + widthPx));
    return texels;
}

function addCells(atlas: UiGlyphAtlas, count: number, firstCodePoint: number = CODE_A): number[] {
    const table = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
    return Array.from({length: count}, (_, index) => atlas.add(table, firstCodePoint + index, maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, index), CELL_WIDTH_PX, CELL_HEIGHT_PX));
}

describe("UiGlyphAtlas", () => {
    test("starts as one 2048-pixel square of one byte per texel, able to grow once to 4096", () => {
        const atlas = new UiGlyphAtlas();
        expect([atlas.sidePx, atlas.textureBytes, UI_GLYPH_ATLAS_FIRST_SIDE_PX, UI_GLYPH_ATLAS_LAST_SIDE_PX]).toEqual([2048, 4 * 1024 * 1024, 2048, 4096]);
    });

    test("glyphs of one height share a shelf left to right with a pixel of padding, and a taller one opens the next shelf below", () => {
        const atlas = new UiGlyphAtlas();
        const table = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
        const first = atlas.add(table, CODE_A, maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, CODE_A), CELL_WIDTH_PX, CELL_HEIGHT_PX);
        const second = atlas.add(table, CODE_B, maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, CODE_B), CELL_WIDTH_PX, CELL_HEIGHT_PX);
        const tall = atlas.add(table, CODE_C, maskOf(CELL_WIDTH_PX, TALL_HEIGHT_PX, CODE_C), CELL_WIDTH_PX, TALL_HEIGHT_PX);
        expect([first, second, tall].map(originOf)).toEqual([[0, 0], [PADDED_CELL_WIDTH_PX, 0], [0, PADDED_CELL_HEIGHT_PX]]);
        expect([atlas.glyphCount, atlas.usedHeightPx]).toEqual([3, PADDED_CELL_HEIGHT_PX + TALL_HEIGHT_PX + UI_GLYPH_PADDING_PX]);
    });

    test("a glyph at least half as tall as a shelf goes on that shelf, a much shorter one opens its own", () => {
        const atlas = new UiGlyphAtlas();
        const table = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
        atlas.add(table, CODE_A, maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, CODE_A), CELL_WIDTH_PX, CELL_HEIGHT_PX);
        const shorter = atlas.add(table, CODE_B, maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX - 1, CODE_B), CELL_WIDTH_PX, CELL_HEIGHT_PX - 1);
        const tiny = atlas.add(table, CODE_C, maskOf(CELL_WIDTH_PX, 1, CODE_C), CELL_WIDTH_PX, 1);
        expect([shorter, tiny].map(originOf)).toEqual([[PADDED_CELL_WIDTH_PX, 0], [0, PADDED_CELL_HEIGHT_PX]]);
    });

    test("tables are keyed by glyph set and size, and remember each code point's origin", () => {
        const atlas = new UiGlyphAtlas();
        const cells = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
        expect(atlas.tableOf(CELL_SET, CELL_SIZE_KEY)).toBe(cells);
        expect(atlas.tableOf(CELL_SET, OTHER_SIZE_KEY)).not.toBe(cells);
        expect(atlas.tableOf(OTHER_SET, CELL_SIZE_KEY)).not.toBe(cells);
        const origin = atlas.add(cells, CODE_A, maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, CODE_A), CELL_WIDTH_PX, CELL_HEIGHT_PX);
        expect(cells.get(CODE_A)).toBe(origin);
        expect(atlas.tableOf(CELL_SET, OTHER_SIZE_KEY).get(CODE_A)).toBeUndefined();
    });

    test("a mask without coverage, or one that could never fit, is blank: remembered, but given no space", () => {
        const atlas = new UiGlyphAtlas(SMALL_SIDE_PX, GROWN_SIDE_PX);
        const table = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
        expect(atlas.add(table, CODE_A, new Uint8Array(CELL_WIDTH_PX * CELL_HEIGHT_PX), CELL_WIDTH_PX, CELL_HEIGHT_PX)).toBe(UI_GLYPH_BLANK);
        expect(atlas.add(table, CODE_B, maskOf(GROWN_SIDE_PX, 1, CODE_B), GROWN_SIDE_PX, 1)).toBe(UI_GLYPH_BLANK);
        expect(atlas.add(table, CODE_C, new Uint8Array(EMPTY), EMPTY, EMPTY)).toBe(UI_GLYPH_BLANK);
        expect([table.get(CODE_A), atlas.glyphCount, atlas.usedHeightPx, atlas.takeUploads()]).toEqual([UI_GLYPH_BLANK, EMPTY, EMPTY, []]);
    });

    test("new glyphs upload as one strip per shelf holding their masks and zero padding, and a frame without new glyphs uploads nothing", () => {
        const atlas = new UiGlyphAtlas();
        const [first, second] = addCells(atlas, 2);
        const tall = atlas.add(atlas.tableOf(CELL_SET, CELL_SIZE_KEY), CODE_C, maskOf(CELL_WIDTH_PX, TALL_HEIGHT_PX, CODE_C), CELL_WIDTH_PX, TALL_HEIGHT_PX);
        const mirror = new UiGpuAtlasMirror().mirror(atlas);
        expect(mirror.uploads).toBe(2);
        expect(texelsAt(mirror, first, CELL_WIDTH_PX, CELL_HEIGHT_PX)).toEqual([...maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, FIRST_SEED)]);
        expect(texelsAt(mirror, second, CELL_WIDTH_PX, CELL_HEIGHT_PX)).toEqual([...maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, FIRST_SEED + 1)]);
        expect(texelsAt(mirror, tall, CELL_WIDTH_PX, TALL_HEIGHT_PX)).toEqual([...maskOf(CELL_WIDTH_PX, TALL_HEIGHT_PX, CODE_C)]);
        expect(texelsAt(mirror, first, 2 * PADDED_CELL_WIDTH_PX, PADDED_CELL_HEIGHT_PX).filter((_, index) => index % (2 * PADDED_CELL_WIDTH_PX) === CELL_WIDTH_PX)).toEqual(new Array(PADDED_CELL_HEIGHT_PX).fill(0));
        expect(atlas.uploadedBytes).toBe(2 * PADDED_CELL_WIDTH_PX * PADDED_CELL_HEIGHT_PX + PADDED_CELL_WIDTH_PX * (TALL_HEIGHT_PX + UI_GLYPH_PADDING_PX));
        const uploadedBefore = atlas.uploadedBytes;
        expect(atlas.takeUploads()).toEqual([]);
        expect(atlas.uploadedBytes).toBe(uploadedBefore);
    });

    test("a glyph added to a shelf that was uploaded before uploads only its own part of the shelf", () => {
        const atlas = new UiGlyphAtlas();
        addCells(atlas, 2);
        atlas.takeUploads();
        const [third] = addCells(atlas, 1, CODE_C);
        const uploads = atlas.takeUploads();
        expect(uploads.map(({leftPx, topPx, widthPx, heightPx}) => [leftPx, topPx, widthPx, heightPx])).toEqual([[...originOf(third), PADDED_CELL_WIDTH_PX, PADDED_CELL_HEIGHT_PX]]);
    });

    test("when the first square is full it grows to the next once, keeping every origin, and a new texture gets everything again", () => {
        const atlas = new UiGlyphAtlas(SMALL_SIDE_PX, GROWN_SIDE_PX);
        const mirror = new UiGpuAtlasMirror();
        const before = addCells(atlas, CELLS_IN_SMALL_ATLAS);
        mirror.mirror(atlas);
        expect(atlas.sidePx).toBe(SMALL_SIDE_PX);
        const [grown] = addCells(atlas, 1, CODE_A + CELLS_IN_SMALL_ATLAS);
        expect(atlas.sidePx).toBe(GROWN_SIDE_PX);
        expect(originOf(grown)).toEqual([CELLS_PER_SMALL_ROW * PADDED_CELL_WIDTH_PX, 0]);
        const table = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
        expect(before.map((_, index) => table.get(CODE_A + index))).toEqual(before);
        const uploadsBefore = mirror.uploads;
        mirror.mirror(atlas);
        expect(mirror.sidePx).toBe(GROWN_SIDE_PX);
        expect(mirror.uploads - uploadsBefore).toBeGreaterThan(1);
        const seeds = [...before.keys(), FIRST_SEED];
        expect([...before, grown].map(origin => texelsAt(mirror, origin, CELL_WIDTH_PX, CELL_HEIGHT_PX))).toEqual(seeds.map(seed => [...maskOf(CELL_WIDTH_PX, CELL_HEIGHT_PX, seed)]));
    });

    test("when the last square is full it has no room, and evicting everything empties it to be filled again", () => {
        const atlas = new UiGlyphAtlas(SMALL_SIDE_PX, SMALL_SIDE_PX);
        const placed = addCells(atlas, CELLS_IN_SMALL_ATLAS + 1);
        expect(placed.at(-1)).toBe(UI_GLYPH_NO_ROOM);
        const table = atlas.tableOf(CELL_SET, CELL_SIZE_KEY);
        expect(table.get(CODE_A + CELLS_IN_SMALL_ATLAS)).toBeUndefined();
        atlas.takeUploads();
        atlas.evictAll();
        expect([atlas.glyphCount, atlas.usedHeightPx, atlas.evictions, atlas.sidePx]).toEqual([EMPTY, EMPTY, ONE_EVICTION, SMALL_SIDE_PX]);
        expect(atlas.tableOf(CELL_SET, CELL_SIZE_KEY)).not.toBe(table);
        const [again] = addCells(atlas, 1, CODE_A + CELLS_IN_SMALL_ATLAS);
        expect(originOf(again)).toEqual([0, 0]);
        expect(atlas.takeUploads().map(upload => upload.bytes.length)).toEqual([PADDED_CELL_WIDTH_PX * PADDED_CELL_HEIGHT_PX]);
        expect(atlas.uploadedBytes).toBeGreaterThan(NO_BYTES);
    });
});
