import type {SpriteImage} from "../../engine/rendering/2d/spriteImage";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import {
    UI_DRAW_BORDER,
    UI_DRAW_CARET,
    UI_DRAW_CLIP_BOTTOM,
    UI_DRAW_CLIP_LEFT,
    UI_DRAW_CLIP_RIGHT,
    UI_DRAW_CLIP_TOP,
    UI_DRAW_FILL,
    UI_DRAW_FLOATS,
    UI_DRAW_HEIGHT,
    UI_DRAW_IMAGE,
    UI_DRAW_TEXT,
    UI_DRAW_WIDTH,
    UI_DRAW_X,
    UI_DRAW_Y,
} from "../../engine/ui/node/uiDrawList";
import type {UiDrawList, UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import {SnappedUiRect, snappedUiEdge} from "../../engine/ui/node/uiSnapping";
import {glyphColumnsOf} from "../../engine/ui/text/textColumns";
import {uiUnitWidthPx} from "./uiPixelScaleSnappingSystem";

const BOUND_LEFT = 0;
const BOUND_TOP = 1;
const BOUND_RIGHT = 2;
const BOUND_BOTTOM = 3;
const BOUND_INTS = 4;
const CARET_WIDTH_PX = 1;
const RESYNC_WINDOW_COMMANDS = 32;
const NOT_FOUND = -1;
const UNVERSIONED = -1;
const NOTHING_REMEMBERED = -1;
const HASH_MULTIPLIER = 0x9E3779B1;
const HASH_POSITION_STEPS_PER_UNIT = 64;
const GROWTH_FACTOR = 2;

function grownInt32(values: Int32Array, required: number): Int32Array {
    return values.length >= required ? values : new Int32Array(Math.max(required, values.length * GROWTH_FACTOR));
}

function grownUint8(values: Uint8Array, required: number): Uint8Array {
    return values.length >= required ? values : new Uint8Array(Math.max(required, values.length * GROWTH_FACTOR));
}

function grownFloat64(values: Float64Array, required: number): Float64Array {
    return values.length >= required ? values : new Float64Array(Math.max(required, values.length * GROWTH_FACTOR));
}

function mixedHash(hash: number, value: number): number {
    return Math.imul(hash ^ value, HASH_MULTIPLIER);
}

function painterVersionOf(painter: UiDrawPainter | undefined): number {
    return painter?.contentVersion?.() ?? UNVERSIONED;
}

function commandHashOf(list: UiDrawList, command: number): number {
    const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
    let hash = mixedHash(list.kinds[command], list.colors[command]);
    hash = mixedHash(hash, (geometry[base + UI_DRAW_X] * HASH_POSITION_STEPS_PER_UNIT) | 0);
    hash = mixedHash(hash, (geometry[base + UI_DRAW_Y] * HASH_POSITION_STEPS_PER_UNIT) | 0);
    hash = mixedHash(hash, (geometry[base + UI_DRAW_WIDTH] * HASH_POSITION_STEPS_PER_UNIT) | 0);
    return mixedHash(hash, list.glyphCounts[command]);
}

export class UiPixelDrawnCommands {
    private _count = 0;
    private _pixelsPerScreenUnitX = NOTHING_REMEMBERED;
    private _kinds: Uint8Array = new Uint8Array(0);
    private _colors: Int32Array = new Int32Array(0);
    private _scales: Float64Array = new Float64Array(0);
    private _geometry: Float64Array = new Float64Array(0);
    private _borders: Uint8Array = new Uint8Array(0);
    private _faces: Uint8Array = new Uint8Array(0);
    private _cornerRadii: Float64Array = new Float64Array(0);
    private _tints: Int32Array = new Int32Array(0);
    private _opacities: Float64Array = new Float64Array(0);
    private _painterVersions: Float64Array = new Float64Array(0);
    private _glyphStarts: Int32Array = new Int32Array(0);
    private _glyphCounts: Int32Array = new Int32Array(0);
    private _glyphs: Int32Array = new Int32Array(0);
    private _hashes: Int32Array = new Int32Array(0);
    private _bounds: Int32Array = new Int32Array(0);
    private _newHashes: Int32Array = new Int32Array(0);
    private readonly _images: (SpriteImage | undefined)[] = [];
    private readonly _painters: (UiDrawPainter | undefined)[] = [];
    private readonly _clip = new SnappedUiRect();
    private readonly _commandBounds = new SnappedUiRect();
    private _changedLeft = 0;
    private _changedTop = 0;
    private _changedRight = 0;
    private _changedBottom = 0;

    public forget(): void {
        this._pixelsPerScreenUnitX = NOTHING_REMEMBERED;
    }

    public remember(list: UiDrawList, pixelsPerScreenUnitX: number, widthPx: number, heightPx: number): void {
        const count = list.count;
        this.reserve(count, list.glyphStarts[count - 1] + list.glyphCounts[count - 1]);
        let glyphTotal = 0;
        for (let command = 0; command < count; command++) {
            this._kinds[command] = list.kinds[command];
            this._colors[command] = list.colors[command];
            this._scales[command] = list.slotScales[list.scaleSlots[command]];
            this._borders[command] = list.borders[command];
            this._faces[command] = list.faces[command];
            this._cornerRadii[command] = list.cornerRadii[command];
            this._tints[command] = list.tints[command];
            this._opacities[command] = list.opacities[command];
            this._images[command] = list.images[command];
            const painter = list.painters[command];
            this._painters[command] = painter;
            this._painterVersions[command] = painterVersionOf(painter);
            const glyphStart = list.glyphStarts[command], glyphCount = list.glyphCounts[command];
            this._glyphStarts[command] = glyphTotal;
            this._glyphCounts[command] = glyphCount;
            this._glyphs.set(list.glyphs.subarray(glyphStart, glyphStart + glyphCount), glyphTotal);
            glyphTotal += glyphCount;
            this._hashes[command] = commandHashOf(list, command);
            const bounds = this.boundsOf(list, command, pixelsPerScreenUnitX, widthPx, heightPx), at = command * BOUND_INTS;
            this._bounds[at + BOUND_LEFT] = bounds.left;
            this._bounds[at + BOUND_TOP] = bounds.top;
            this._bounds[at + BOUND_RIGHT] = bounds.right;
            this._bounds[at + BOUND_BOTTOM] = bounds.bottom;
        }
        this._geometry.set(list.geometry.subarray(0, count * UI_DRAW_FLOATS));
        this._images.length = count;
        this._painters.length = count;
        this._count = count;
        this._pixelsPerScreenUnitX = pixelsPerScreenUnitX;
    }

    public changedArea(list: UiDrawList, pixelsPerScreenUnitX: number, widthPx: number, heightPx: number, changed: SnappedUiRect): boolean {
        if (pixelsPerScreenUnitX !== this._pixelsPerScreenUnitX) return false;
        const newCount = list.count, oldCount = this._count;
        const newHashes = this._newHashes = grownInt32(this._newHashes, newCount);
        for (let command = 0; command < newCount; command++) newHashes[command] = commandHashOf(list, command);
        this._changedLeft = widthPx;
        this._changedTop = heightPx;
        this._changedRight = 0;
        this._changedBottom = 0;
        let fresh = 0, old = 0;
        while (fresh < newCount && old < oldCount && !this.changesWholeFrame(widthPx, heightPx)) {
            if (this.sameCommand(list, fresh, old)) {
                fresh++;
                old++;
                continue;
            }
            const oldMatch = this.oldMatchOf(list, fresh, old + 1), freshMatch = this.freshMatchOf(list, fresh + 1, old);
            if (oldMatch !== NOT_FOUND && (freshMatch === NOT_FOUND || oldMatch - old <= freshMatch - fresh)) {
                for (; old < oldMatch; old++) this.addOld(old);
            } else if (freshMatch !== NOT_FOUND) {
                for (; fresh < freshMatch; fresh++) this.addFresh(list, fresh, widthPx, heightPx);
            } else {
                this.addFresh(list, fresh++, widthPx, heightPx);
                this.addOld(old++);
            }
        }
        for (; fresh < newCount; fresh++) this.addFresh(list, fresh, widthPx, heightPx);
        for (; old < oldCount; old++) this.addOld(old);
        changed.set(this._changedLeft, this._changedTop, this._changedRight, this._changedBottom);
        return true;
    }

    private changesWholeFrame(widthPx: number, heightPx: number): boolean {
        return this._changedLeft <= 0 && this._changedTop <= 0 && this._changedRight >= widthPx && this._changedBottom >= heightPx;
    }

    private oldMatchOf(list: UiDrawList, fresh: number, fromOld: number): number {
        const end = Math.min(this._count, fromOld + RESYNC_WINDOW_COMMANDS);
        for (let old = fromOld; old < end; old++) if (this.sameCommand(list, fresh, old)) return old;
        return NOT_FOUND;
    }

    private freshMatchOf(list: UiDrawList, fromFresh: number, old: number): number {
        const end = Math.min(list.count, fromFresh + RESYNC_WINDOW_COMMANDS);
        for (let fresh = fromFresh; fresh < end; fresh++) if (this.sameCommand(list, fresh, old)) return fresh;
        return NOT_FOUND;
    }

    private addOld(old: number): void {
        const at = old * BOUND_INTS, bounds = this._bounds;
        this.addArea(bounds[at + BOUND_LEFT], bounds[at + BOUND_TOP], bounds[at + BOUND_RIGHT], bounds[at + BOUND_BOTTOM]);
    }

    private addFresh(list: UiDrawList, fresh: number, widthPx: number, heightPx: number): void {
        const bounds = this.boundsOf(list, fresh, this._pixelsPerScreenUnitX, widthPx, heightPx);
        this.addArea(bounds.left, bounds.top, bounds.right, bounds.bottom);
    }

    private addArea(left: number, top: number, right: number, bottom: number): void {
        if (left >= right || top >= bottom) return;
        this._changedLeft = Math.min(this._changedLeft, left);
        this._changedTop = Math.min(this._changedTop, top);
        this._changedRight = Math.max(this._changedRight, right);
        this._changedBottom = Math.max(this._changedBottom, bottom);
    }

    private sameCommand(list: UiDrawList, fresh: number, old: number): boolean {
        if (this._newHashes[fresh] !== this._hashes[old]) return false;
        const kind = list.kinds[fresh];
        if (kind !== this._kinds[old] || list.colors[fresh] !== this._colors[old] || list.slotScales[list.scaleSlots[fresh]] !== this._scales[old]) return false;
        const freshBase = fresh * UI_DRAW_FLOATS, oldBase = old * UI_DRAW_FLOATS, geometry = list.geometry;
        for (let float = 0; float < UI_DRAW_FLOATS; float++) if (geometry[freshBase + float] !== this._geometry[oldBase + float]) return false;
        if (list.borders[fresh] !== this._borders[old] || list.faces[fresh] !== this._faces[old] || list.cornerRadii[fresh] !== this._cornerRadii[old]) return false;
        if (list.tints[fresh] !== this._tints[old] || list.opacities[fresh] !== this._opacities[old] || list.images[fresh] !== this._images[old]) return false;
        const painter = list.painters[fresh];
        if (painter !== this._painters[old]) return false;
        if (painter !== undefined) {
            const version = painterVersionOf(painter);
            if (version === UNVERSIONED || version !== this._painterVersions[old]) return false;
        }
        return this.sameGlyphs(list, fresh, old);
    }

    private sameGlyphs(list: UiDrawList, fresh: number, old: number): boolean {
        const count = list.glyphCounts[fresh];
        if (count !== this._glyphCounts[old]) return false;
        const freshStart = list.glyphStarts[fresh], oldStart = this._glyphStarts[old], glyphs = list.glyphs;
        for (let glyph = 0; glyph < count; glyph++) if (glyphs[freshStart + glyph] !== this._glyphs[oldStart + glyph]) return false;
        return true;
    }

    private boundsOf(list: UiDrawList, command: number, pixelsPerScreenUnitX: number, widthPx: number, heightPx: number): SnappedUiRect {
        const base = command * UI_DRAW_FLOATS, geometry = list.geometry;
        const unitWidthPx = uiUnitWidthPx(list.slotScales[list.scaleSlots[command]], pixelsPerScreenUnitX);
        const unitHeightPx = unitWidthPx * SCREEN_UNIT_HEIGHT_PER_WIDTH;
        const clip = this._clip.snapEdges(
            geometry[base + UI_DRAW_CLIP_LEFT], geometry[base + UI_DRAW_CLIP_TOP],
            geometry[base + UI_DRAW_CLIP_RIGHT], geometry[base + UI_DRAW_CLIP_BOTTOM], unitWidthPx, unitHeightPx,
        ).clampTo(widthPx, heightPx);
        const bounds = this._commandBounds;
        const kind = list.kinds[command];
        if (kind === UI_DRAW_TEXT) {
            const left = snappedUiEdge(geometry[base + UI_DRAW_X], unitWidthPx), top = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
            const start = list.glyphStarts[command], end = start + list.glyphCounts[command];
            let columns = 0;
            for (let glyph = start; glyph < end; glyph++) columns += glyphColumnsOf(list.glyphs[glyph]);
            return bounds.set(left, top, Math.ceil(left + columns * unitWidthPx), Math.ceil(top + unitHeightPx)).intersect(clip);
        }
        if (kind === UI_DRAW_IMAGE) {
            const left = snappedUiEdge(geometry[base + UI_DRAW_X], unitWidthPx), top = snappedUiEdge(geometry[base + UI_DRAW_Y], unitHeightPx);
            const right = left + snappedUiEdge(geometry[base + UI_DRAW_WIDTH], unitWidthPx), bottom = top + snappedUiEdge(geometry[base + UI_DRAW_HEIGHT], unitHeightPx);
            return bounds.set(left, top, right, bottom).intersect(clip);
        }
        if (kind === UI_DRAW_FILL || kind === UI_DRAW_BORDER || kind === UI_DRAW_CARET) {
            bounds.snapRect(geometry[base + UI_DRAW_X], geometry[base + UI_DRAW_Y], geometry[base + UI_DRAW_WIDTH], geometry[base + UI_DRAW_HEIGHT], unitWidthPx, unitHeightPx);
            if (kind === UI_DRAW_CARET) bounds.right = bounds.left + CARET_WIDTH_PX;
            return bounds.intersect(clip);
        }
        return bounds.set(clip.left, clip.top, clip.right, clip.bottom);
    }

    private reserve(count: number, glyphCount: number): void {
        this._kinds = grownUint8(this._kinds, count);
        this._colors = grownInt32(this._colors, count);
        this._scales = grownFloat64(this._scales, count);
        this._geometry = grownFloat64(this._geometry, count * UI_DRAW_FLOATS);
        this._borders = grownUint8(this._borders, count);
        this._faces = grownUint8(this._faces, count);
        this._cornerRadii = grownFloat64(this._cornerRadii, count);
        this._tints = grownInt32(this._tints, count);
        this._opacities = grownFloat64(this._opacities, count);
        this._painterVersions = grownFloat64(this._painterVersions, count);
        this._glyphStarts = grownInt32(this._glyphStarts, count);
        this._glyphCounts = grownInt32(this._glyphCounts, count);
        this._glyphs = grownInt32(this._glyphs, Number.isFinite(glyphCount) ? glyphCount : 0);
        this._hashes = grownInt32(this._hashes, count);
        this._bounds = grownInt32(this._bounds, count * BOUND_INTS);
    }
}
