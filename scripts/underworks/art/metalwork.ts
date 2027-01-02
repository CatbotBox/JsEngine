import {Random} from "../../../src/engine/math";
import type {HexColorText} from "../../../src/engine/rendering";
import {mixedRgb} from "../../shopkeeper/art/ink";
import {hashed} from "../../swarm/art/noise";
import {OAK_LEAVES, paintLeaves} from "./foliage";
import type {LeafBall} from "./foliage";
import {Paper, rgbOf} from "./paper";

export type Tones = readonly [outline: HexColorText, dark: HexColorText, base: HexColorText, light: HexColorText];

export const IRON: Tones = ["#2a2529", "#4a4449", "#6b6268", "#91878b"];
export const TEAL: Tones = ["#1b3a42", "#2f6a73", "#4b949a", "#8fccc6"];
export const COPPER: Tones = ["#4b2a22", "#94502f", "#cb7a45", "#f3ac6c"];
export const VERDIGRIS: Tones = ["#1f4a45", "#3f8577", "#66ad98", "#a1d6bd"];
export const BRASSY: Tones = ["#5a3a1c", "#b07a2e", "#e0aa48", "#ffdd8c"];
export const CREAM: Tones = ["#6d5f52", "#c9b797", "#eadcbc", "#fff6dc"];
export const WOOD: Tones = ["#3f2a22", "#7d543a", "#a9784f", "#d2a273"];
export const RED: Tones = ["#5a2420", "#a83e30", "#d9604a", "#f59378"];
export const SLATE: Tones = ["#28293a", "#444763", "#626788", "#8e95b3"];
export const GLASS: Tones = ["#3c6b70", "#7fc0bf", "#b5e6dd", "#ecfff8"];
export const YELLOW: Tones = ["#5f431a", "#c48d22", "#f2c13c", "#ffe68a"];
export const STONE: Tones = ["#4c4747", "#8b8580", "#b3aca3", "#d8d1c5"];

const SHADE_RGB = rgbOf("#1c2a2e");
const SHADE_ALPHA = 76;
const SHINGLE_PX = 8;

export const WindowLight = {On: "On", Off: "Off"} as const;

export type WindowLight = typeof WindowLight[keyof typeof WindowLight];

export class Metalwork extends Paper {
    public shadow(centreX: number, centreY: number, radiusX: number, radiusY: number): this {
        return this.ellipse(centreX, centreY, radiusX, radiusY, SHADE_RGB, SHADE_ALPHA);
    }

    public shadowBox(left: number, top: number, width: number, height: number): this {
        return this.rect(left, top, width, height, SHADE_RGB, SHADE_ALPHA);
    }

    public box(left: number, top: number, width: number, height: number, [outline, dark, base, light]: Tones): this {
        return this.rect(left, top, width, height, rgbOf(outline)).rect(left + 1, top + 1, width - 2, height - 2, rgbOf(base)).rect(left + 1, top + 1, width - 2, 2, rgbOf(light)).rect(left + 1, top + 1, 2, height - 2, rgbOf(light))
            .rect(left + 1, top + height - 3, width - 2, 2, rgbOf(dark)).rect(left + width - 3, top + 1, 2, height - 2, rgbOf(dark));
    }

    public planks(left: number, top: number, width: number, height: number, [outline, dark, base, light]: Tones, seed: number, plankPx = 8): this {
        this.rect(left, top, width, height, rgbOf(outline));
        for (let x = 0; x < width - 2; x += plankPx) {
            const face = mixedRgb(rgbOf(base), rgbOf(hashed(x, 1, seed) < 0.5 ? dark : light), hashed(x, 2, seed) * 0.45), plank = Math.min(plankPx - 1, width - 2 - x);
            this.rect(left + 1 + x, top + 1, plank, height - 2, face).rect(left + 1 + x, top + 1, 1, height - 2, mixedRgb(face, rgbOf(light), 0.5)).rect(left + 3 + x, top + 4 + Math.floor(hashed(x, 3, seed) * (height - 14)), 1, 6, mixedRgb(face, rgbOf(dark), 0.7));
        }
        return this.rect(left + 1, top + height - 4, width - 2, 3, rgbOf(dark), 150);
    }

    public bricks(left: number, top: number, width: number, height: number, [outline, dark, base, light]: Tones, seed: number): this {
        this.rect(left, top, width, height, rgbOf(outline));
        for (let row = 0; row * 6 + 1 < height - 1; row++) for (let x = row % 2 * -7; x < width - 2; x += 14) {
            const from = Math.max(0, x), to = Math.min(width - 2, x + 13), face = mixedRgb(rgbOf(base), rgbOf(hashed(x, row, seed) < 0.5 ? dark : light), hashed(row, x, seed) * 0.6), tall = Math.min(5, height - 2 - row * 6);
            if (to > from) this.rect(left + 1 + from, top + 1 + row * 6, to - from, tall, face).rect(left + 1 + from, top + 1 + row * 6, to - from, 1, mixedRgb(face, rgbOf(light), 0.5));
        }
        return this;
    }

    public shingles(left: number, top: number, width: number, height: number, [outline, dark, base, light]: Tones, seed: number): this {
        this.rect(left, top, width, height, rgbOf(outline));
        for (let y = 0; y < height - 2; y++) for (let x = 0; x < width - 2; x++) {
            const row = Math.floor(y / SHINGLE_PX), along = x + row % 2 * 6, shingle = Math.floor(along / 12), inRow = y % SHINGLE_PX, tone = hashed(shingle, row, seed), depth = y / height;
            const face = mixedRgb(rgbOf(base), rgbOf(tone < 0.5 ? dark : light), Math.abs(tone - 0.5) * 0.9 + (depth < 0.12 ? 0.2 : 0));
            const isJoint = along % 12 === 0 && inRow > 1, isEdge = inRow === SHINGLE_PX - 1 || inRow === SHINGLE_PX - 2 && (along % 12 < 2 || along % 12 > 10);
            this.put(left + 1 + x, top + 1 + y, isEdge || isJoint ? rgbOf(dark) : inRow === 0 ? mixedRgb(face, rgbOf(outline), 0.35) : inRow === 1 ? mixedRgb(face, rgbOf(light), 0.6) : face);
        }
        return this.rect(left - 2, top, width + 4, 5, rgbOf(outline)).rect(left - 1, top + 1, width + 2, 3, rgbOf(light)).rect(left - 2, top + height - 4, width + 4, 5, rgbOf(outline)).rect(left - 1, top + height - 3, width + 2, 3, rgbOf(base)).rect(left - 1, top + height - 3, width + 2, 1, rgbOf(light));
    }

    public tank(left: number, top: number, width: number, height: number, [outline, dark, base, light]: Tones): this {
        for (let x = 0; x < width; x++) {
            const across = (x + 0.5) / width, dip = Math.round(Math.sqrt(Math.max(0, 1 - (across * 2 - 1) ** 2)) * width * 0.13), isEdge = x === 0 || x === width - 1;
            const rgb = rgbOf(isEdge ? outline : across < 0.12 ? base : across < 0.3 ? light : across < 0.66 ? base : dark);
            this.rect(left + x, top - dip, 1, height + 2 * dip, rgb).put(left + x, top - dip, rgbOf(outline)).put(left + x, top + height + dip, rgbOf(outline));
        }
        return this;
    }

    public band(left: number, top: number, width: number, thicknessPx: number, [outline, dark, base, light]: Tones): this {
        for (let x = 0; x < width; x++) {
            const across = (x + 0.5) / width, dip = Math.round(Math.sqrt(Math.max(0, 1 - (across * 2 - 1) ** 2)) * width * 0.13);
            this.rect(left + x, top + dip - 1, 1, thicknessPx + 2, rgbOf(outline)).rect(left + x, top + dip, 1, thicknessPx, rgbOf(across < 0.12 ? base : across < 0.34 ? light : across < 0.7 ? base : dark));
            if (x % 7 === 3) this.put(left + x, top + dip + (thicknessPx >> 1), rgbOf(outline));
        }
        return this;
    }

    public lid(left: number, top: number, width: number, [outline, dark, base, light]: Tones): this {
        const radiusX = width / 2, radiusY = width * 0.13 + 1;
        return this.ellipse(left + radiusX, top, radiusX, radiusY, rgbOf(outline)).ellipse(left + radiusX, top, radiusX - 1, radiusY - 1, rgbOf(base)).ellipse(left + radiusX - 2, top - 1, radiusX - 4, Math.max(1, radiusY - 3), rgbOf(light)).ellipse(left + radiusX + 1, top + 1, radiusX - 6, Math.max(1, radiusY - 4), mixedRgb(rgbOf(base), rgbOf(dark), 0.3));
    }

    public ball(centreX: number, centreY: number, radiusX: number, radiusY: number, [outline, dark, base, light]: Tones): this {
        this.ellipse(centreX, centreY, radiusX + 1, radiusY + 1, rgbOf(outline));
        for (let y = -Math.ceil(radiusY); y <= radiusY; y++) for (let x = -Math.ceil(radiusX); x <= radiusX; x++) {
            const right = (x + 0.5) / radiusX, down = (y + 0.5) / radiusY;
            if (right * right + down * down > 1) continue;
            const glow = Math.hypot(right + 0.36, down + 0.42), edge = -(right * 0.5 + down * 0.8);
            this.put(centreX + x, centreY + y, rgbOf(glow < 0.3 ? light : edge < -0.44 ? dark : edge > 0.42 && glow < 0.85 ? light : base));
        }
        return this;
    }

    public bar(fromX: number, fromY: number, toX: number, toY: number, thicknessPx: number, [outline, dark, base, light]: Tones): this {
        const length = Math.max(1, Math.hypot(toX - fromX, toY - fromY)), acrossX = -(toY - fromY) / length, acrossY = (toX - fromX) / length, half = thicknessPx / 2, flip = acrossX * 0.4 + acrossY > 0 ? 1 : -1;
        for (const isInner of [false, true]) for (let y = Math.floor(Math.min(fromY, toY) - half - 2); y <= Math.max(fromY, toY) + half + 2; y++) for (let x = Math.floor(Math.min(fromX, toX) - half - 2); x <= Math.max(fromX, toX) + half + 2; x++) {
            const along = ((x + 0.5 - fromX) * (toX - fromX) + (y + 0.5 - fromY) * (toY - fromY)) / length, side = ((x + 0.5 - fromX) * acrossX + (y + 0.5 - fromY) * acrossY) * flip;
            if (along < (isInner ? 0 : -1) || along > length + (isInner ? 0 : 1) || Math.abs(side) > half + (isInner ? 0 : 1)) continue;
            this.put(x, y, rgbOf(!isInner ? outline : side < -half * 0.45 ? light : side > half * 0.45 ? dark : base));
        }
        return this;
    }

    public cog(centreX: number, centreY: number, radius: number, teeth: number, turnRad: number, flatten: number, [outline, dark, base, light]: Tones, holeShare = 0.3): this {
        const reach = Math.ceil(radius) + 2, toothed = (x: number, y: number, grow: number): boolean => {
            const distance = Math.hypot(x, y), tooth = Math.cos((Math.atan2(y, x) - turnRad) * teeth);
            return distance < radius * (tooth > 0.15 ? 1 : tooth > -0.2 ? 0.9 : 0.8) + grow && distance > radius * holeShare - grow;
        };
        for (const isInner of [false, true]) for (let y = -reach; y <= reach; y++) for (let x = -reach; x <= reach; x++) {
            const right = x + 0.5, down = (y + 0.5) / flatten;
            if (Math.abs(down) > reach || !toothed(right, down, isInner ? 0 : 1.6)) continue;
            const distance = Math.hypot(right, down) / radius, light01 = -(right * 0.5 + down * 0.85) / radius;
            this.put(centreX + x, centreY + y, rgbOf(!isInner ? outline : distance > 0.62 && distance < 0.67 || distance < holeShare + 0.06 ? dark : light01 > 0.42 ? light : light01 < -0.5 ? dark : base));
        }
        return this;
    }

    public window(left: number, top: number, width: number, height: number, light: WindowLight): this {
        const isLit = light === WindowLight.On;
        this.rect(left, top, width, height, rgbOf("#2b2730")).rect(left + 2, top + 2, width - 4, height - 4, rgbOf(isLit ? "#ffd070" : "#6fb2b8")).rect(left + 2, top + 2, width - 4, 3, rgbOf(isLit ? "#fff0b4" : "#c0e6e0"));
        return this.rect(left + (width >> 1) - 1, top + 2, 2, height - 4, rgbOf("#2b2730")).rect(left + 2, top + (height >> 1), width - 4, 1, rgbOf("#2b2730")).rect(left - 1, top + height, width + 2, 2, rgbOf("#d8d1c5"));
    }

    public door(left: number, top: number, width: number, height: number, [outline, dark, base, light]: Tones): this {
        this.rect(left - 2, top - 2, width + 4, height + 2, rgbOf(outline)).rect(left, top, width, height, rgbOf(base)).rect(left, top, width, 2, rgbOf(light));
        for (let x = 4; x < width; x += 5) this.rect(left + x, top, 1, height, rgbOf(dark));
        return this.rect(left + width - 5, top + (height >> 1), 2, 3, rgbOf("#ffe68a"));
    }

    public moss(seed: number, left: number, top: number, width: number, height: number, clumps: number, size = 7): this {
        const random = new Random(seed), balls: LeafBall[] = [];
        for (let clump = 0; clump < clumps; clump++) {
            const x = left + random.next() * width, y = top + random.next() * height;
            for (let ball = 0; ball < 3; ball++) balls.push({x: Math.round(x + random.between(-size, size)), y: Math.round(y + random.between(-size * 0.35, size * 0.35)), radius: random.between(size * 0.55, size)});
        }
        paintLeaves(this, balls.sort((a, b) => a.y - b.y), OAK_LEAVES, seed);
        return this;
    }

    public pattern(rows: readonly string[], left: number, top: number, colors: Readonly<Record<string, HexColorText>>, scale = 1): this {
        rows.forEach((row, y) => [...row].forEach((letter, x) => {
            const color = colors[letter];
            if (color !== undefined) this.rect(left + x * scale, top + y * scale, scale, scale, rgbOf(color));
        }));
        return this;
    }
}
