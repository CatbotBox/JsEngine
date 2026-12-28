import {readFileSync} from "fs";
import {join} from "path";
import {inflate} from "../../src/engine/assets/image/inflate";
import {decodePng} from "../../src/engine/assets/image/png";
import type {SquareImage} from "../../src/toolchain/build/squareImage";
import {REPO_ROOT} from "../../src/toolchain/repoPaths";
import {RGBA_BYTES} from "./art/canvas";
import {FRAME_WIDTH_PX} from "./art/people/body";

export interface ShopIconLayout {
    readonly sizePx: number;
    readonly screenPxPerArtPx: number;
}

interface Sprite {
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8Array;
}

type Rgb = readonly [number, number, number];

const SPRITES_FOLDER = join(REPO_ROOT, "demo", "shopkeeper", "sprites");
const ALPHA_BYTE = 3;
const OPAQUE = 255;
const HALF = 0.5;
const KEEPER = {left: -23, top: -23};
const COUNTER = {top: 9, panelLeft: -6, panelColumn: 15, panelColumns: 13};
const COIN = {left: 4, top: 4};
const WALL_ROW = 40;
const WALL_REPEAT_COLUMNS = 16;
const WALL_BRIGHTNESS = 1.15;
const LAMP = {x: -3, y: -8, radiusPx: 21, rings: 5, strength: 0.42, color: [255, 176, 96] as Rgb};

function spriteOf(name: string): Sprite {
    return decodePng(readFileSync(join(SPRITES_FOLDER, `${name}.png`)), {inflate});
}

function wrapped(value: number, period: number): number {
    return (value % period + period) % period;
}

class ArtPixels {
    private readonly _rgba: Uint8Array;

    public constructor(public readonly halfSize: number) {
        this._rgba = new Uint8Array((halfSize * 2) ** 2 * RGBA_BYTES);
    }

    public each(paint: (x: number, y: number) => Rgb): void {
        for (let y = -this.halfSize; y < this.halfSize; y++) for (let x = -this.halfSize; x < this.halfSize; x++) this._rgba.set([...paint(x, y), OPAQUE], this.indexOf(x, y));
    }

    public put(x: number, y: number, rgba: Uint8Array): void {
        if (rgba[ALPHA_BYTE] !== OPAQUE || x < -this.halfSize || y < -this.halfSize || x >= this.halfSize || y >= this.halfSize) return;
        this._rgba.set(rgba, this.indexOf(x, y));
    }

    public at(x: number, y: number): Uint8Array {
        const index = this.indexOf(x, y);
        return this._rgba.subarray(index, index + RGBA_BYTES);
    }

    private indexOf(x: number, y: number): number {
        return ((y + this.halfSize) * this.halfSize * 2 + x + this.halfSize) * RGBA_BYTES;
    }
}

function pixelOf(sprite: Sprite, column: number, row: number): Uint8Array {
    const index = (row * sprite.width + column) * RGBA_BYTES;
    return sprite.rgba.subarray(index, index + RGBA_BYTES);
}

function stamp(pixels: ArtPixels, sprite: Sprite, left: number, top: number, columns: number, rows: number): void {
    for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) pixels.put(left + column, top + row, pixelOf(sprite, column, row));
}

function paintWall(pixels: ArtPixels): void {
    const wall = spriteOf("wallRed");
    pixels.each((x, y) => {
        const paper = pixelOf(wall, wrapped(x, WALL_REPEAT_COLUMNS), WALL_ROW), nearness = Math.max(0, 1 - Math.hypot(x + HALF - LAMP.x, y + HALF - LAMP.y) / LAMP.radiusPx);
        const glow = Math.ceil(nearness * LAMP.rings) / LAMP.rings * LAMP.strength;
        const lit = (channel: number): number => Math.min(OPAQUE, Math.round(paper[channel] * WALL_BRIGHTNESS * (1 - glow) + LAMP.color[channel] * glow));
        return [lit(0), lit(1), lit(2)];
    });
}

function paintCounter(pixels: ArtPixels): void {
    const counter = spriteOf("counter");
    for (let x = -pixels.halfSize; x < pixels.halfSize; x++) {
        for (let row = 0; row < counter.height; row++) pixels.put(x, COUNTER.top + row, pixelOf(counter, COUNTER.panelColumn + wrapped(x - COUNTER.panelLeft, COUNTER.panelColumns), row));
    }
}

export function shopIconPicture({sizePx, screenPxPerArtPx}: ShopIconLayout): SquareImage {
    const pixels = new ArtPixels(Math.ceil(sizePx * HALF / screenPxPerArtPx)), keeper = spriteOf("shopkeeper"), coin = spriteOf("coin");
    paintWall(pixels);
    stamp(pixels, keeper, KEEPER.left, KEEPER.top, FRAME_WIDTH_PX, COUNTER.top - KEEPER.top);
    paintCounter(pixels);
    stamp(pixels, coin, COIN.left, COIN.top, coin.width, coin.height);
    const rgba = new Uint8Array(sizePx * sizePx * RGBA_BYTES), artPx = (px: number): number => Math.floor((px - sizePx * HALF) / screenPxPerArtPx);
    for (let y = 0; y < sizePx; y++) for (let x = 0; x < sizePx; x++) rgba.set(pixels.at(artPx(x), artPx(y)), (y * sizePx + x) * RGBA_BYTES);
    return {sizePx, rgba};
}
