import {uiGpuAtlasOriginOf} from "./uiGpuInstances";

export const UI_GLYPH_ATLAS_FIRST_SIDE_PX = 2048;
export const UI_GLYPH_ATLAS_LAST_SIDE_PX = 4096;
export const UI_GLYPH_ATLAS_GROWTH_FACTOR = 2;
export const UI_GLYPH_PADDING_PX = 1;
export const UI_GLYPH_BLANK = -1;
export const UI_GLYPH_NO_ROOM = -2;
export const MAX_SHELF_HEIGHT_PER_GLYPH_HEIGHT = 2;

const ATLAS_ORIGIN_PX = 0;
const NO_COVERAGE = 0;
const NONE = 0;

export type UiGlyphTable = Map<number, number>;

export interface UiGlyphUpload {
    readonly leftPx: number;
    readonly topPx: number;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly bytes: Uint8Array;
}

interface AtlasGlyph {
    readonly mask: Uint8Array;
    readonly widthPx: number;
    readonly heightPx: number;
    readonly leftPx: number;
}

interface Shelf {
    readonly topPx: number;
    readonly heightPx: number;
    readonly glyphs: AtlasGlyph[];
    usedWidthPx: number;
    uploadedWidthPx: number;
    uploadedGlyphs: number;
}

function isBlank(mask: Uint8Array, widthPx: number, heightPx: number): boolean {
    const end = widthPx * heightPx;
    for (let index = 0; index < end; index++) if (mask[index] !== NO_COVERAGE) return false;
    return true;
}

function copyGlyph(strip: Uint8Array, stripLeftPx: number, stripWidthPx: number, glyph: AtlasGlyph): void {
    for (let row = 0; row < glyph.heightPx; row++) {
        const from = row * glyph.widthPx;
        strip.set(glyph.mask.subarray(from, from + glyph.widthPx), row * stripWidthPx + glyph.leftPx - stripLeftPx);
    }
}

export type UiGlyphAtlasUploads = Pick<UiGlyphAtlas, "sidePx" | "reuploadAll" | "takeUploads">;

export class UiGlyphAtlas {
    private _sidePx: number;
    private _sets = new Map<object, Map<number, UiGlyphTable>>();
    private _shelves: Shelf[] = [];
    private _nextShelfTopPx = ATLAS_ORIGIN_PX;
    private _glyphCount = NONE;
    private _addedGlyphs = NONE;
    private _uploadedBytes = NONE;
    private _evictions = NONE;

    public constructor(firstSidePx: number = UI_GLYPH_ATLAS_FIRST_SIDE_PX, private readonly lastSidePx: number = UI_GLYPH_ATLAS_LAST_SIDE_PX) {
        this._sidePx = firstSidePx;
    }

    public get sidePx(): number {
        return this._sidePx;
    }

    public get textureBytes(): number {
        return this._sidePx * this._sidePx;
    }

    public get glyphCount(): number {
        return this._glyphCount;
    }

    public get addedGlyphs(): number {
        return this._addedGlyphs;
    }

    public get uploadedBytes(): number {
        return this._uploadedBytes;
    }

    public get evictions(): number {
        return this._evictions;
    }

    public get usedHeightPx(): number {
        return this._nextShelfTopPx;
    }

    public tableOf(glyphSet: object, sizeKey: number): UiGlyphTable {
        let sizes = this._sets.get(glyphSet);
        if (sizes === undefined) this._sets.set(glyphSet, sizes = new Map());
        let table = sizes.get(sizeKey);
        if (table === undefined) sizes.set(sizeKey, table = new Map());
        return table;
    }

    public add(table: UiGlyphTable, codePoint: number, mask: Uint8Array, widthPx: number, heightPx: number): number {
        const origin = this.placed(mask, widthPx, heightPx);
        if (origin !== UI_GLYPH_NO_ROOM) table.set(codePoint, origin);
        return origin;
    }

    public evictAll(): void {
        this._sets = new Map();
        this._shelves = [];
        this._nextShelfTopPx = ATLAS_ORIGIN_PX;
        this._glyphCount = NONE;
        this._evictions++;
    }

    public reuploadAll(): void {
        for (const shelf of this._shelves) {
            shelf.uploadedWidthPx = ATLAS_ORIGIN_PX;
            shelf.uploadedGlyphs = NONE;
        }
    }

    public takeUploads(): UiGlyphUpload[] {
        const uploads: UiGlyphUpload[] = [];
        for (const shelf of this._shelves) {
            if (shelf.uploadedGlyphs === shelf.glyphs.length) continue;
            const leftPx = shelf.uploadedWidthPx, widthPx = shelf.usedWidthPx - leftPx, heightPx = shelf.heightPx;
            const bytes = new Uint8Array(widthPx * heightPx);
            for (let index = shelf.uploadedGlyphs; index < shelf.glyphs.length; index++) copyGlyph(bytes, leftPx, widthPx, shelf.glyphs[index]);
            uploads.push({leftPx, topPx: shelf.topPx, widthPx, heightPx, bytes});
            shelf.uploadedWidthPx = shelf.usedWidthPx;
            shelf.uploadedGlyphs = shelf.glyphs.length;
            this._uploadedBytes += bytes.length;
        }
        return uploads;
    }

    private placed(mask: Uint8Array, widthPx: number, heightPx: number): number {
        const paddedWidthPx = widthPx + UI_GLYPH_PADDING_PX, paddedHeightPx = heightPx + UI_GLYPH_PADDING_PX;
        if (paddedWidthPx > this.lastSidePx || paddedHeightPx > this.lastSidePx || isBlank(mask, widthPx, heightPx)) return UI_GLYPH_BLANK;
        let shelf = this.shelfFor(paddedWidthPx, paddedHeightPx);
        while (shelf === undefined && this._sidePx < this.lastSidePx) {
            this._sidePx = Math.min(this.lastSidePx, this._sidePx * UI_GLYPH_ATLAS_GROWTH_FACTOR);
            shelf = this.shelfFor(paddedWidthPx, paddedHeightPx);
        }
        if (shelf === undefined) return UI_GLYPH_NO_ROOM;
        const leftPx = shelf.usedWidthPx;
        shelf.glyphs.push({mask, widthPx, heightPx, leftPx});
        shelf.usedWidthPx += paddedWidthPx;
        this._glyphCount++;
        this._addedGlyphs++;
        return uiGpuAtlasOriginOf(leftPx, shelf.topPx);
    }

    private shelfFor(paddedWidthPx: number, paddedHeightPx: number): Shelf | undefined {
        const opensShelf = this._nextShelfTopPx + paddedHeightPx <= this._sidePx && paddedWidthPx <= this._sidePx;
        const fitting = this.bestFittingShelf(paddedWidthPx, paddedHeightPx);
        if (fitting !== undefined && (!opensShelf || fitting.heightPx <= paddedHeightPx * MAX_SHELF_HEIGHT_PER_GLYPH_HEIGHT)) return fitting;
        return opensShelf ? this.openShelf(paddedHeightPx) : undefined;
    }

    private bestFittingShelf(paddedWidthPx: number, paddedHeightPx: number): Shelf | undefined {
        let best: Shelf | undefined;
        for (const shelf of this._shelves) {
            if (shelf.heightPx < paddedHeightPx || this._sidePx - shelf.usedWidthPx < paddedWidthPx) continue;
            if (best === undefined || shelf.heightPx < best.heightPx) best = shelf;
        }
        return best;
    }

    private openShelf(heightPx: number): Shelf {
        const shelf: Shelf = {topPx: this._nextShelfTopPx, heightPx, glyphs: [], usedWidthPx: ATLAS_ORIGIN_PX, uploadedWidthPx: ATLAS_ORIGIN_PX, uploadedGlyphs: NONE};
        this._shelves.push(shelf);
        this._nextShelfTopPx += heightPx;
        return shelf;
    }
}
