import {Color} from "../../../src/engine/rendering";
import type {HexColorText} from "../../../src/engine/rendering";
import {cloudNoise} from "./noise";
import {PIXELS_PER_UNIT} from "./painter";
import type {FlatArt} from "./shots";

const NEBULA_WIDTH_UNITS = 160;
const NEBULA_HEIGHT_UNITS = 96;
const CLOUD_UNITS = 32;
const CLOUD_COLUMNS = NEBULA_WIDTH_UNITS / CLOUD_UNITS;
const CLOUD_ROWS = NEBULA_HEIGHT_UNITS / CLOUD_UNITS;
const NO_WRAP = 4096;
const CHECKERED_SHARE = 0.2;
const RIM_UNITS = 0.4;
const ASTEROID_LIT_RGB = Color.hex("#465070");
const ASTEROID_RGB = Color.hex("#2a334c");
const ASTEROID_SHADED_RGB = Color.hex("#171c2e");
const STAR_GLINT_RGB = Color.hex("#707880");

type Tones = readonly Color[];

function banded(tones: Tones, level: number, x: number, y: number): Color {
    const at = Math.min(1, Math.max(0, level)) * tones.length, band = Math.min(tones.length - 1, Math.floor(at));
    const checkered = (Math.floor(x * PIXELS_PER_UNIT) + Math.floor(y * PIXELS_PER_UNIT)) % 2 === 0;
    return tones[at - band > 1 - CHECKERED_SHARE && checkered ? Math.min(tones.length - 1, band + 1) : band];
}

function nebula(name: string, seed: number, toneTexts: readonly HexColorText[]): FlatArt {
    const tones = toneTexts.map(Color.hex);
    return {
        name, widthUnits: NEBULA_WIDTH_UNITS, heightUnits: NEBULA_HEIGHT_UNITS, headings: 1, frames: 1,
        colorAt: () => (x, y) => {
            const u = x / CLOUD_UNITS + CLOUD_COLUMNS, v = y / CLOUD_UNITS + CLOUD_ROWS;
            const bend = cloudNoise(u, v, CLOUD_COLUMNS, CLOUD_ROWS, 3, seed + 20) * 1.6;
            const cloud = cloudNoise(u + bend, v + bend * 0.6, CLOUD_COLUMNS, CLOUD_ROWS, 5, seed), dust = cloudNoise(u - bend, v, CLOUD_COLUMNS, CLOUD_ROWS, 4, seed + 40);
            const density = Math.max(0, (cloud - 0.38) * 2.3) * (0.45 + Math.min(1, Math.max(0, (dust - 0.35) * 3)));
            return banded(tones, density, x, y);
        },
    };
}

function planet(name: string, radiusUnits: number, seed: number, stretch: number, toneTexts: readonly HexColorText[], ringed: boolean): FlatArt {
    const tones = toneTexts.map(Color.hex), sizeUnits = Math.ceil(radiusUnits * (ringed ? 3.8 : 2.1));
    return {
        name, widthUnits: sizeUnits, heightUnits: Math.ceil(radiusUnits * 2.1), headings: 1, frames: 1,
        colorAt: () => (x, y) => {
            const distance = Math.hypot(x, y) / radiusUnits, ringY = (y - x * 0.22) * 3.6, ringDistance = Math.hypot(x, ringY) / radiusUnits;
            const inRing = ringed && ringDistance > 1.32 && ringDistance < 1.85 && Math.abs(ringDistance - 1.6) > 0.05;
            if (inRing && (ringY > 0 || distance > 1)) return tones[ringDistance < 1.6 ? tones.length - 1 : tones.length - 2];
            if (distance > 1) return undefined;
            if (distance > 1 - RIM_UNITS / radiusUnits && x + y > 0) return tones[1];
            const depth = Math.sqrt(1 - distance * distance), lit = (-x * 0.5 - y * 0.55) / radiusUnits + depth * 0.62;
            const surface = cloudNoise(x / radiusUnits * 2 / (0.4 + depth) + 32, y / radiusUnits * 2 * stretch + 32, NO_WRAP, NO_WRAP, 3, seed);
            return banded(tones, lit * 0.95 + (surface - 0.5) * 0.45 * Math.min(1, lit * 3), x, y);
        },
    };
}

function asteroid(name: string, sizeUnits: number, seed: number): FlatArt {
    const radius = sizeUnits * 0.42;
    return {
        name, widthUnits: sizeUnits, heightUnits: sizeUnits, headings: 1, frames: 1,
        colorAt: () => (x, y) => {
            const bump = cloudNoise(x / radius * 1.6 + 32, y / radius * 1.6 + 32, NO_WRAP, NO_WRAP, 2, seed), distance = Math.hypot(x, y * 1.2) / radius + (bump - 0.5) * 0.9;
            if (distance > 1) return undefined;
            const lit = -(x + y) / radius + (bump - 0.5) * 1.4;
            return lit > 0.55 ? ASTEROID_LIT_RGB : lit > -0.35 ? ASTEROID_RGB : ASTEROID_SHADED_RGB;
        },
    };
}

const STAR_SMALL: FlatArt = {name: "starSmall", widthUnits: 0.5, heightUnits: 0.5, headings: 1, frames: 1, colorAt: () => () => Color.WHITE};
const STAR_LARGE: FlatArt = {
    name: "starLarge", widthUnits: 1.5, heightUnits: 1.5, headings: 1, frames: 1,
    colorAt: () => (x, y) => Math.max(Math.abs(x), Math.abs(y)) < 0.25 ? Color.WHITE : Math.min(Math.abs(x), Math.abs(y)) < 0.25 ? STAR_GLINT_RGB : undefined,
};

export const BACKDROPS: readonly FlatArt[] = [
    nebula("nebulaViolet", 5, ["#070916", "#0b0e20", "#10112a", "#171434", "#1f183c"]),
    nebula("nebulaTeal", 71, ["#050a12", "#07111a", "#091922", "#0b222a", "#0e2b31"]),
    nebula("nebulaEmber", 137, ["#09070d", "#100a12", "#190d17", "#22111a", "#2c161c"]),
];
export const SKY_OBJECTS: readonly FlatArt[] = [
    planet("planetViolet", 13, 3, 1, ["#15172f", "#1f224a", "#30356a", "#4a508c"], false),
    planet("planetTeal", 10, 9, 4.5, ["#0a1c24", "#12323a", "#1f4c50", "#38706c"], true),
    planet("planetEmber", 16, 27, 1.4, ["#1c0f14", "#2e151a", "#482420", "#68402f"], false),
    asteroid("asteroidLarge", 9, 5), asteroid("asteroidSmall", 5, 17), STAR_SMALL, STAR_LARGE,
];
