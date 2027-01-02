import {chanceAt, landNoise} from "./landNoise";
import {brightened, PixelPicture} from "./landPixels";
import type {LandPlan, PlacedThing} from "./landPlan";

export const PAINTED_TILES = 8;
export const OVERLAP_PX = 2;

const ABOVE_PX = 96;
const BELOW_PX = 64;
const BESIDE_PX = 24;
const THING_REACH_TILES = 4;
const MOST_CORNERS = 4;
const HALF = 0.5;
const COARSE_NOISE_PX = 13;
const FINE_NOISE_PX = 4;
const COARSE_SEED = 7;
const FINE_SEED = 8;
const PATCH_SEED = 9;
const PATCH_TILES = 5.5;
const PATCH_EDGE = 0.22;
const SHADE_SEED = 10;
const SHADE_TILES = 9;
const SHADE_RANGE = 0.13;
const SHADE_CELL_PX = 8;
const RIM_PX = 2;
const RIM_LIGHT = 1.28;
const SIDE_RIM_LIGHT = 1.12;
const SHADOW = 0.68;
const SOFT_SHADOW = 0.84;
const SHADOW_PX_PER_RISE = 6;
const SHADOW_LEAN_PX = 3;
const SIDE_SHADOW_PX = 8;
const DEPTH_STEPS = 4;
const DEPTH_PX_PER_RISE = 3;
const DEPTH_SHADE = 0.55;
const LIP_SHADE = 0.74;
const LIP_LIGHT = 1.1;
const UNDER_LIP_SHADE = 0.84;
const FAR = 255;
const LEVEL = 0;

export interface PaintedLand {
    readonly picture: PixelPicture;
    readonly standingThings: readonly PlacedThing[];
}

export class LandPainter {
    private readonly _widthPx: number;
    private readonly _heightPx: number;
    private readonly _sidePx: number;
    private readonly _grounds: Uint8Array;
    private readonly _below: Uint8Array;
    private readonly _above: Uint8Array;
    private readonly _rises: Int8Array;
    private readonly _riseOf: Int8Array;
    private _left = 0;
    private _top = 0;

    public constructor(private readonly _plan: LandPlan, private readonly _tilePx: number) {
        this._sidePx = PAINTED_TILES * _tilePx + OVERLAP_PX;
        this._widthPx = this._sidePx + 2 * BESIDE_PX;
        this._heightPx = this._sidePx + ABOVE_PX + BELOW_PX;
        this._grounds = new Uint8Array(this._widthPx * this._heightPx);
        this._below = new Uint8Array(this._widthPx * this._heightPx);
        this._above = new Uint8Array(this._widthPx * this._heightPx);
        this._rises = new Int8Array(this._widthPx * this._heightPx);
        this._riseOf = Int8Array.from(_plan.grounds, ({look}) => look.rise);
    }

    public paint(column: number, row: number): PaintedLand {
        const leftPx = column * PAINTED_TILES * this._tilePx, topPx = row * PAINTED_TILES * this._tilePx, picture = PixelPicture.blank(this._sidePx, this._sidePx), standingThings: PlacedThing[] = [];
        this._left = leftPx - BESIDE_PX;
        this._top = topPx - ABOVE_PX;
        this.layGrounds();
        this.measureDrops();
        this.color(picture);
        const firstColumn = column * PAINTED_TILES, firstRow = row * PAINTED_TILES;
        for (let tileRow = firstRow - THING_REACH_TILES; tileRow < firstRow + PAINTED_TILES + THING_REACH_TILES; tileRow++) {
            for (let tileColumn = firstColumn - THING_REACH_TILES; tileColumn < firstColumn + PAINTED_TILES + THING_REACH_TILES; tileColumn++) {
                const placed = this._plan.thingAt(tileColumn, tileRow);
                if (placed === undefined) continue;
                const {thing: {look, low}, xPx, yPx, stands} = placed;
                if (low !== undefined && !stands) picture.stamp(low, xPx - Math.round(low.widthPx * HALF) - leftPx, yPx + look.footPx - low.heightPx - topPx);
                if ((look.high !== undefined || stands) && tileColumn >= firstColumn && tileColumn < firstColumn + PAINTED_TILES && tileRow >= firstRow && tileRow < firstRow + PAINTED_TILES) standingThings.push(placed);
            }
        }
        return {picture, standingThings};
    }

    private layGrounds(): void {
        const half = this._tilePx * HALF, firstColumn = Math.floor((this._left - half) / this._tilePx), firstRow = Math.floor((this._top - half) / this._tilePx);
        for (let row = firstRow; row * this._tilePx + half < this._top + this._heightPx; row++) {
            for (let column = firstColumn; column * this._tilePx + half < this._left + this._widthPx; column++) this.layBetween(column, row);
        }
    }

    private layBetween(column: number, row: number): void {
        const tilePx = this._tilePx, plan = this._plan, corners = [plan.groundAt(column, row), plan.groundAt(column + 1, row), plan.groundAt(column, row + 1), plan.groundAt(column + 1, row + 1)] as const;
        const startX = (column + HALF) * tilePx - this._left, startY = (row + HALF) * tilePx - this._top, fromX = Math.max(0, startX), toX = Math.min(this._widthPx, startX + tilePx), fromY = Math.max(0, startY), toY = Math.min(this._heightPx, startY + tilePx);
        if (corners.every(ground => ground === corners[0])) {
            for (let y = fromY; y < toY; y++) this._grounds.fill(corners[0], y * this._widthPx + fromX, y * this._widthPx + toX);
            return;
        }
        const present = [...new Set(corners)].sort((a, b) => b - a), lowest = present[present.length - 1];
        for (let y = fromY; y < toY; y++) for (let x = fromX; x < toX; x++) {
            let chosen = lowest;
            for (const ground of present) {
                if (ground === lowest) break;
                if (this.covers(ground, corners, x - startX, y - startY, x + this._left, y + this._top)) {
                    chosen = ground;
                    break;
                }
            }
            this._grounds[y * this._widthPx + x] = chosen;
        }
    }

    private covers(ground: number, corners: readonly [number, number, number, number], x: number, y: number, worldX: number, worldY: number): boolean {
        const {slabPx, roughness} = this._plan.grounds[ground].look, tilePx = this._tilePx;
        if (slabPx >= tilePx) return corners[Number(x >= tilePx * HALF) + 2 * Number(y >= tilePx * HALF)] >= ground;
        const atX = Math.floor(x / slabPx) * slabPx + slabPx * HALF, atY = Math.floor(y / slabPx) * slabPx + slabPx * HALF, right = atX / tilePx, down = atY / tilePx;
        let weight = 0;
        for (let corner = 0; corner < MOST_CORNERS; corner++) if (corners[corner] >= ground) weight += ((corner & 1) === 0 ? 1 - right : right) * ((corner & 2) === 0 ? 1 - down : down);
        const slabX = Math.floor(worldX / slabPx), slabY = Math.floor(worldY / slabPx);
        const noise = slabPx > 1 ? chanceAt(slabX, slabY, COARSE_SEED) - HALF : landNoise(worldX / COARSE_NOISE_PX, worldY / COARSE_NOISE_PX, COARSE_SEED) + landNoise(worldX / FINE_NOISE_PX, worldY / FINE_NOISE_PX, FINE_SEED) * HALF - HALF * (1 + HALF);
        return weight + noise * roughness > HALF;
    }

    private measureDrops(): void {
        const width = this._widthPx, size = width * this._heightPx, rises = this._rises, below = this._below, above = this._above;
        for (let at = 0; at < size; at++) rises[at] = this._riseOf[this._grounds[at]];
        below.fill(FAR, size - width);
        above.fill(FAR, 0, width);
        for (let at = size - width - 1; at >= 0; at--) below[at] = rises[at + width] < rises[at] ? 0 : Math.min(FAR, below[at + width] + 1);
        for (let at = width; at < size; at++) above[at] = rises[at - width] > rises[at] ? 0 : Math.min(FAR, above[at - width] + 1);
    }

    private color(picture: PixelPicture): void {
        const shades = this.shades();
        for (let y = 0; y < this._sidePx; y++) for (let x = 0; x < this._sidePx; x++) {
            const at = (y + ABOVE_PX) * this._widthPx + x + BESIDE_PX, shade = shades.at(x, y);
            picture.pixels[y * this._sidePx + x] = this.colorAt(at, x + this._left + BESIDE_PX, y + this._top + ABOVE_PX, shade);
        }
    }

    private shades(): {readonly at: (x: number, y: number) => number} {
        const cells = Math.ceil(this._sidePx / SHADE_CELL_PX) + 2, values = new Float32Array(cells * cells), left = this._left + BESIDE_PX, top = this._top + ABOVE_PX, sizePx = SHADE_TILES * this._tilePx;
        for (let row = 0; row < cells; row++) for (let column = 0; column < cells; column++) {
            values[row * cells + column] = 1 + (landNoise((left + column * SHADE_CELL_PX) / sizePx, (top + row * SHADE_CELL_PX) / sizePx, SHADE_SEED) - HALF) * 2 * SHADE_RANGE;
        }
        return {at: (x, y) => values[Math.floor(y / SHADE_CELL_PX) * cells + Math.floor(x / SHADE_CELL_PX)]};
    }

    private colorAt(at: number, worldX: number, worldY: number, shade: number): number {
        const index = this._grounds[at], {look, picture, patch, face} = this._plan.grounds[index], width = this._widthPx;
        if (look.rise > LEVEL) {
            const below = this._below[at];
            if (face !== undefined && below < face.heightPx) return face.repeatedAt(worldX, face.heightPx - 1 - below);
            const isLowEdge = face !== undefined && below < face.heightPx + RIM_PX, isSide = this._rises[at - RIM_PX] < look.rise || this._rises[at + RIM_PX] < look.rise || this._rises[at - RIM_PX * width] < look.rise;
            return brightened(this.textureAt(picture, patch, look.patchShare, worldX, worldY), isLowEdge ? RIM_LIGHT : isSide ? SIDE_RIM_LIGHT : shade);
        }
        if (look.rise < LEVEL) {
            const above = this._above[at], bank = above === FAR ? undefined : this._plan.grounds[this._grounds[at - (above + 1) * width]].face ?? face;
            if (bank !== undefined && above < bank.heightPx) return bank.repeatedAt(worldX, above);
        }
        const color = this.textureAt(picture, patch, look.patchShare, worldX, worldY);
        return brightened(color, shade * (look.rise < LEVEL ? this.depthAt(at, look.rise) : this.shadowAt(at, look.rise) * this.lipAt(at, index)));
    }

    private textureAt(picture: PixelPicture, patch: PixelPicture | undefined, patchShare: number, worldX: number, worldY: number): number {
        if (patch === undefined) return picture.repeatedAt(worldX, worldY);
        const sizePx = PATCH_TILES * this._tilePx, value = landNoise(worldX / sizePx, worldY / sizePx, PATCH_SEED) + (landNoise(worldX / COARSE_NOISE_PX, worldY / COARSE_NOISE_PX, PATCH_SEED) - HALF) * PATCH_EDGE + (chanceAt(worldX >> 1, worldY >> 1, PATCH_SEED) - HALF) * PATCH_EDGE * HALF;
        return (value < patchShare ? patch : picture).repeatedAt(worldX, worldY);
    }

    private depthAt(at: number, rise: number): number {
        const rises = this._rises;
        for (let step = 1; step <= DEPTH_STEPS; step++) {
            const beside = step * DEPTH_PX_PER_RISE * -rise, isNearSide = rises[at - Math.min(beside, BESIDE_PX)] > rise || rises[at + Math.min(beside, BESIDE_PX)] > rise;
            if (isNearSide || rises[at + step * DEPTH_PX_PER_RISE * this._widthPx] > rise) return 1 - DEPTH_SHADE * (1 - (step - 1) / DEPTH_STEPS) * Math.min(1, -rise * HALF);
        }
        return 1;
    }

    private shadowAt(at: number, rise: number): number {
        const rises = this._rises, distance = this._above[at - SHADOW_LEAN_PX];
        if (distance < FAR) {
            const reach = rises[at - SHADOW_LEAN_PX - (distance + 1) * this._widthPx] * SHADOW_PX_PER_RISE;
            if (rises[at - SHADOW_LEAN_PX] === rise && distance < reach) return distance >= reach - RIM_PX ? SOFT_SHADOW : SHADOW;
        }
        for (let step = RIM_PX; step <= SIDE_SHADOW_PX; step += RIM_PX) if (rises[at - step] > LEVEL && step <= rises[at - step] * SHADOW_LEAN_PX) return SOFT_SHADOW;
        return 1;
    }

    private lipAt(at: number, ground: number): number {
        const width = this._widthPx, below = this._grounds[at + width], above = this._grounds[at - width];
        if (below < ground && this._rises[at + width] <= LEVEL) return LIP_SHADE;
        if (above < ground && this._rises[at - width] <= LEVEL) return LIP_LIGHT;
        if (above > ground || this._grounds[at - 2 * width] > ground) return UNDER_LIP_SHADE;
        return this._grounds[at - 1] < ground || this._grounds[at + 1] < ground ? LIP_SHADE : 1;
    }
}
