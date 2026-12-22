import {Resource} from "../../core";
import type {SpriteImage} from "../../rendering/2d/spriteImage";
import {TextColor} from "../../rendering/textColor";
import type {UiBorderStyle} from "../layout/flexStyle";
import {imageHeightUnits, imageWidthUnits} from "../layout/imageUnits";
import {COLUMN_METRICS, measuresColumns} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import type {SnappedUiRect} from "./uiSnapping";

export const UI_DRAW_FILL = 0;
export const UI_DRAW_BORDER = 1;
export const UI_DRAW_TEXT = 2;
export const UI_DRAW_CARET = 3;
export const UI_DRAW_IMAGE = 4;
export const UI_DRAW_PAINTER = 5;
export const UI_DRAW_FONT_TEXT = 6;

export interface UiDrawPainter<Target = unknown> {
    paint(target: Target, area: SnappedUiRect, clip: SnappedUiRect, shapeClipOrNone?: SnappedUiRect): void;
    contentVersion?(): number;
    stillShown?(area: SnappedUiRect, clip: SnappedUiRect): void;
}

export const UI_BORDER_NONE = 0;
export const UI_BORDER_SINGLE = 1;
export const UI_BORDER_DOUBLE = 2;
export const UI_BORDER_THICK = 3;

export const UI_DRAW_X = 0;
export const UI_DRAW_Y = 1;
export const UI_DRAW_WIDTH = 2;
export const UI_DRAW_HEIGHT = 3;
export const UI_DRAW_CLIP_LEFT = 4;
export const UI_DRAW_CLIP_TOP = 5;
export const UI_DRAW_CLIP_RIGHT = 6;
export const UI_DRAW_CLIP_BOTTOM = 7;
export const UI_DRAW_FLOATS = 8;

const BORDER_CODES: Readonly<Record<UiBorderStyle, number>> = {
    none: UI_BORDER_NONE,
    single: UI_BORDER_SINGLE,
    double: UI_BORDER_DOUBLE,
    thick: UI_BORDER_THICK,
};

const INITIAL_CAPACITY_COMMANDS = 16;
const INITIAL_CAPACITY_GLYPHS = 64;
const CAPACITY_GROWTH_FACTOR = 2;
const NO_GLYPHS = 0;
const TEXT_HEIGHT_UNITS = 1;
const CARET_WIDTH_UNITS = 1;
const NO_SLOT = -1;
const NO_OPEN_TEXT = -1;
const NO_OPEN_FILL = -1;
const NO_TINT = 0;
const NO_OPACITY = 0;
const SQUARE_CORNER_RADIUS = 0;

function grownCapacity(capacity: number, required: number): number {
    let grown = capacity;
    while (grown < required) grown *= CAPACITY_GROWTH_FACTOR;
    return grown;
}

function grownInt32(values: Int32Array, capacity: number): Int32Array {
    const next = new Int32Array(capacity);
    next.set(values);
    return next;
}

function grownUint8(values: Uint8Array, capacity: number): Uint8Array {
    const next = new Uint8Array(capacity);
    next.set(values);
    return next;
}

function grownFloat64(values: Float64Array, capacity: number): Float64Array {
    const next = new Float64Array(capacity);
    next.set(values);
    return next;
}

export class UiDrawList extends Resource {
    public textMetrics = COLUMN_METRICS;
    private _count = 0;
    private _version = 0;
    private _kinds: Uint8Array = new Uint8Array(INITIAL_CAPACITY_COMMANDS);
    private _scaleSlots: Int32Array = new Int32Array(INITIAL_CAPACITY_COMMANDS);
    private _colors: Int32Array = new Int32Array(INITIAL_CAPACITY_COMMANDS);
    private _borders: Uint8Array = new Uint8Array(INITIAL_CAPACITY_COMMANDS);
    private _glyphStarts: Int32Array = new Int32Array(INITIAL_CAPACITY_COMMANDS);
    private _glyphCounts: Int32Array = new Int32Array(INITIAL_CAPACITY_COMMANDS);
    private _tints: Int32Array = new Int32Array(INITIAL_CAPACITY_COMMANDS);
    private _opacities: Float64Array = new Float64Array(INITIAL_CAPACITY_COMMANDS);
    private _cornerRadii: Float64Array = new Float64Array(INITIAL_CAPACITY_COMMANDS);
    private readonly _images: (SpriteImage | undefined)[] = [];
    private readonly _painters: (UiDrawPainter | undefined)[] = [];
    private _geometry = new Float64Array(INITIAL_CAPACITY_COMMANDS * UI_DRAW_FLOATS);
    private _glyphs: Int32Array = new Int32Array(INITIAL_CAPACITY_GLYPHS);
    private _glyphTotal = 0;
    private readonly _slotScales: number[] = [];
    private _slot = NO_SLOT;
    private _clipLeft = 0;
    private _clipTop = 0;
    private _clipRight = 0;
    private _clipBottom = 0;
    private _openText = NO_OPEN_TEXT;
    private _openFill = NO_OPEN_FILL;

    public get count(): number {
        return this._count;
    }

    public get version(): number {
        return this._version;
    }

    public get kinds(): Uint8Array {
        return this._kinds;
    }

    public get scaleSlots(): Int32Array {
        return this._scaleSlots;
    }

    public get colors(): Int32Array {
        return this._colors;
    }

    public get borders(): Uint8Array {
        return this._borders;
    }

    public get glyphStarts(): Int32Array {
        return this._glyphStarts;
    }

    public get glyphCounts(): Int32Array {
        return this._glyphCounts;
    }

    public get tints(): Int32Array {
        return this._tints;
    }

    public get opacities(): Float64Array {
        return this._opacities;
    }

    public get cornerRadii(): Float64Array {
        return this._cornerRadii;
    }

    public get images(): readonly (SpriteImage | undefined)[] {
        return this._images;
    }

    public get painters(): readonly (UiDrawPainter | undefined)[] {
        return this._painters;
    }

    public get geometry(): Float64Array {
        return this._geometry;
    }

    public get glyphs(): Int32Array {
        return this._glyphs;
    }

    public get slotScales(): readonly number[] {
        return this._slotScales;
    }

    public clear(): void {
        this._count = 0;
        this._glyphTotal = 0;
        this._slotScales.length = 0;
        this._slot = NO_SLOT;
        this._openText = NO_OPEN_TEXT;
        this._openFill = NO_OPEN_FILL;
        this._images.length = 0;
        this._painters.length = 0;
    }

    public finish(): void {
        this._version++;
    }

    public beginRoot(scale: number): void {
        this._slot = this._slotScales.length;
        this._slotScales.push(scale);
    }

    public useScale(scale: number): void {
        if (this._slotScales[this._slot] !== scale) this.beginRoot(scale);
    }

    public clipTo(left: number, top: number, right: number, bottom: number): void {
        this._clipLeft = left;
        this._clipTop = top;
        this._clipRight = Math.max(left, right);
        this._clipBottom = Math.max(top, bottom);
    }

    public fillRect(x: number, y: number, width: number, height: number, color: TextColor, cornerRadius: number = SQUARE_CORNER_RADIUS): void {
        const command = this.append(UI_DRAW_FILL, x, y, width, height, color);
        this._cornerRadii[command] = cornerRadius;
    }

    public border(x: number, y: number, width: number, height: number, style: UiBorderStyle, color: TextColor, cornerRadius: number = SQUARE_CORNER_RADIUS): void {
        const command = this.append(UI_DRAW_BORDER, x, y, width, height, color);
        this._borders[command] = BORDER_CODES[style];
        this._cornerRadii[command] = cornerRadius;
    }

    public caret(x: number, y: number, color: TextColor): void {
        this.append(UI_DRAW_CARET, x, y, CARET_WIDTH_UNITS, TEXT_HEIGHT_UNITS, color);
    }

    public image(x: number, y: number, image: SpriteImage, tint: number, opacity: number, widthUnits: number = imageWidthUnits(image.widthUnits), heightUnits: number = imageHeightUnits(image.heightUnits)): void {
        const command = this.append(UI_DRAW_IMAGE, x, y, widthUnits, heightUnits, TextColor.DEFAULT);
        this._images[command] = image;
        this._tints[command] = tint;
        this._opacities[command] = opacity;
    }

    public paint(x: number, y: number, widthUnits: number, heightUnits: number, painter: UiDrawPainter): void {
        this._painters[this.append(UI_DRAW_PAINTER, x, y, widthUnits, heightUnits, TextColor.DEFAULT)] = painter;
    }

    public beginText(x: number, y: number, foreground: TextColor): void {
        this._openFill = NO_OPEN_FILL;
        this.openText(UI_DRAW_TEXT, x, y, foreground);
    }

    public beginProseText(x: number, y: number, foreground: TextColor, background: TextColor = TextColor.DEFAULT): void {
        this._openFill = TextColor.isDefault(background) ? NO_OPEN_FILL : this.append(UI_DRAW_FILL, x, y, 0, TEXT_HEIGHT_UNITS, background);
        this.openText(measuresColumns(this.textMetrics) ? UI_DRAW_TEXT : UI_DRAW_FONT_TEXT, x, y, foreground);
    }

    public addGlyph(codePoint: number, advanceUnits: number): void {
        const text = this._openText;
        if (this._glyphTotal >= this._glyphs.length) this._glyphs = grownInt32(this._glyphs, grownCapacity(this._glyphs.length, this._glyphTotal + 1));
        this._glyphs[this._glyphTotal++] = codePoint;
        this._glyphCounts[text]++;
        this._geometry[text * UI_DRAW_FLOATS + UI_DRAW_WIDTH] += advanceUnits;
        if (this._openFill !== NO_OPEN_FILL) this._geometry[this._openFill * UI_DRAW_FLOATS + UI_DRAW_WIDTH] += advanceUnits;
    }

    private openText(kind: number, x: number, y: number, foreground: TextColor): void {
        this._openText = this.append(kind, x, y, 0, TEXT_HEIGHT_UNITS, foreground);
        this._glyphStarts[this._openText] = this._glyphTotal;
    }

    private append(kind: number, x: number, y: number, width: number, height: number, color: TextColor): number {
        const command = this._count;
        this.ensureCapacity(command + 1);
        this._kinds[command] = kind;
        this._scaleSlots[command] = this._slot;
        this._colors[command] = color as number;
        this._borders[command] = UI_BORDER_NONE;
        this._glyphStarts[command] = this._glyphTotal;
        this._glyphCounts[command] = NO_GLYPHS;
        this._tints[command] = NO_TINT;
        this._opacities[command] = NO_OPACITY;
        this._cornerRadii[command] = SQUARE_CORNER_RADIUS;
        this._images[command] = undefined;
        this._painters[command] = undefined;
        const base = command * UI_DRAW_FLOATS, geometry = this._geometry;
        geometry[base + UI_DRAW_X] = x;
        geometry[base + UI_DRAW_Y] = y;
        geometry[base + UI_DRAW_WIDTH] = width;
        geometry[base + UI_DRAW_HEIGHT] = height;
        geometry[base + UI_DRAW_CLIP_LEFT] = this._clipLeft;
        geometry[base + UI_DRAW_CLIP_TOP] = this._clipTop;
        geometry[base + UI_DRAW_CLIP_RIGHT] = this._clipRight;
        geometry[base + UI_DRAW_CLIP_BOTTOM] = this._clipBottom;
        this._count = command + 1;
        return command;
    }

    private ensureCapacity(count: number): void {
        if (count <= this._kinds.length) return;
        const capacity = grownCapacity(this._kinds.length, count);
        this._kinds = grownUint8(this._kinds, capacity);
        this._scaleSlots = grownInt32(this._scaleSlots, capacity);
        this._colors = grownInt32(this._colors, capacity);
        this._borders = grownUint8(this._borders, capacity);
        this._glyphStarts = grownInt32(this._glyphStarts, capacity);
        this._glyphCounts = grownInt32(this._glyphCounts, capacity);
        this._tints = grownInt32(this._tints, capacity);
        this._opacities = grownFloat64(this._opacities, capacity);
        this._cornerRadii = grownFloat64(this._cornerRadii, capacity);
        const geometry = new Float64Array(capacity * UI_DRAW_FLOATS);
        geometry.set(this._geometry);
        this._geometry = geometry;
    }
}
