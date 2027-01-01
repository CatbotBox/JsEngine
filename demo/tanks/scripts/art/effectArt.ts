import {LoopMode, SpriteAnimation, SpriteAnimationClip} from "@jsengine/engine/animation";
import {FULL_TURN_RAD, Random} from "@jsengine/engine/math";
import {drawTurnsOf, ParticleTurn} from "@jsengine/engine/particles";
import type {ParticleEffect} from "@jsengine/engine/particles";
import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import {EffectLook} from "../../generated/resources";
import {ArtCanvas} from "./artCanvas";
import {disc, line, PIXEL_UNITS, polygon, ring} from "./artKit";
import {paintParts, PLAIN_FRAME, SMOOTH_FRAME} from "./artParts";
import type {ArtPart} from "./artParts";

type EffectLayer = ParticleEffect["layers"][number];

interface EffectDrawing {
    readonly frames: number;
    readonly variants: number;
    readonly sizeUnits: number;
    readonly pointed?: true;
    readonly alone?: true;
    readonly ownColours?: true;
    readonly unfading?: true;
    readonly smooth?: true;
    readonly draw: (progress: number, random: Random) => readonly ArtPart[];
}

const WHITE = Color.hex("#ffffff");
const HOT_RGB = Color.hex("#fff3c4");
const FLAME_RGB = Color.hex("#ffa63a");
const BURN_RGB = Color.hex("#d9481c");
const EMBER_RGB = Color.hex("#8a2f1c");
const SOOT_RGB = Color.hex("#4a403a");
const DARK_SOOT_RGB = Color.hex("#2b2522");
const WOOD_RGB = Color.hex("#c8925a");
const STONE_RGB = Color.hex("#7d756d");
const VARIANT_SEED = 7919;
const WHOLE = 1;
const PUFF_SHADES = 3;
const SHARD_HALF_UNITS = 0.535;
const RING_MARKS = 4;
const SMALLEST_RING_UNITS = 2;
const LARGEST_RING_UNITS = 6;
const FRAME_MS = 1;
const NOT_TURNED = 0;
const ONE_PARTICLE = 1;
const ALONG_FLIGHT = Object.assign(new ParticleTurn(), {alongFlight: true});

interface Puff {
    readonly x: number;
    readonly y: number;
    readonly radius: number;
}

function puffsAround(random: Random, count: number, radius: number, nearest: number, furthest: number, thinnest: number, thickest: number): readonly Puff[] {
    return Array.from({length: count}, (_, index) => {
        const angle = (index + random.between(-0.3, 0.3)) * FULL_TURN_RAD / count, away = radius * random.between(nearest, furthest);
        return {x: Math.cos(angle) * away, y: Math.sin(angle) * away, radius: radius * random.between(thinnest, thickest)};
    });
}

function shadedPuffs(puffs: readonly Puff[], shades: readonly Color[]): readonly ArtPart[] {
    return shades.flatMap((rgb, step) => puffs.map(({x, y, radius}) => {
        const lift = radius * step / PUFF_SHADES;
        return disc(x - lift * 0.45, y - lift * 0.65, radius - lift, {rgb});
    }));
}

function variantRandom(variant: number): Random {
    return new Random((variant + WHOLE) * VARIANT_SEED);
}

function drawFlash(progress: number, random: Random): readonly ArtPart[] {
    const size = WHOLE - progress * 0.55, reach = 3.6 * size, width = 0.8 * size;
    return [
        polygon([[-0.5, 0], [0.35, -width], [reach, random.between(-0.15, 0.15)], [0.35, width]], 0, {rgb: FLAME_RGB}),
        ...[-1, 1].map(side => polygon([[-0.2, 0], [0.5, side * 1.5 * size], [0.85, side * 0.2]], 0, {rgb: FLAME_RGB})),
        polygon([[-0.2, 0], [0.4, -width * 0.55], [reach * 0.7, 0], [0.4, width * 0.55]], 0, {rgb: HOT_RGB}),
        disc(0.4, 0, 0.42 * size, {rgb: WHITE}),
    ];
}

function drawSmoke(progress: number, random: Random): readonly ArtPart[] {
    const radius = 0.6 + progress * 0.8, thinning = WHOLE - progress * 0.45;
    return shadedPuffs([{x: 0, y: 0, radius: radius * 0.6 * thinning}, ...puffsAround(random, 5, radius, 0.45, 0.65, 0.4 * thinning, 0.6 * thinning)], [Color.hex("#b4b4b4"), Color.hex("#dadada"), Color.hex("#f6f6f6")]);
}

function drawBlast(progress: number, random: Random): readonly ArtPart[] {
    const grown = WHOLE - (WHOLE - progress) ** 2.4, radius = 0.9 + grown * 2.5, thinning = WHOLE - Math.max(0, progress - 0.4) * 1.25;
    const outer = puffsAround(random, 10, radius, 0.62, 0.86, 0.26 * thinning, 0.42 * thinning), inner = puffsAround(random, 6, radius, 0.1, 0.5, 0.3 * thinning, 0.44 * thinning), all = [...outer, ...inner];
    if (progress < 0.2) return [...shadedPuffs(all, [BURN_RGB, FLAME_RGB]), disc(0, 0, radius * 0.72, {rgb: HOT_RGB}), disc(0, 0, radius * 0.45, {rgb: WHITE})];
    if (progress < 0.5) return [...shadedPuffs(outer, [EMBER_RGB, BURN_RGB, FLAME_RGB]), ...shadedPuffs(inner, [FLAME_RGB, HOT_RGB])];
    if (progress < 0.75) return [...shadedPuffs(outer, [DARK_SOOT_RGB, SOOT_RGB]), ...shadedPuffs(inner, [EMBER_RGB, BURN_RGB, FLAME_RGB])];
    return shadedPuffs(all, [DARK_SOOT_RGB, SOOT_RGB]);
}

function drawSplinter(progress: number, random: Random): readonly ArtPart[] {
    const angle = (random.next() + progress) * FULL_TURN_RAD, half = random.between(0.4, 0.9), x = Math.cos(angle) * half, y = Math.sin(angle) * half;
    return [line([-x, -y + PIXEL_UNITS], [x, y + PIXEL_UNITS], 0, {rgb: WOOD_RGB, tone: 0.5}), line([-x, -y], [x, y], 0, {rgb: WOOD_RGB, tone: random.between(0.85, 1.2)})];
}

function drawRing(progress: number): readonly ArtPart[] {
    const radius = SMALLEST_RING_UNITS + (LARGEST_RING_UNITS - SMALLEST_RING_UNITS) * progress, marks = Array.from({length: RING_MARKS}, (_, mark) => {
        const angle = (mark + 0.5) * FULL_TURN_RAD / RING_MARKS, x = Math.cos(angle), y = Math.sin(angle);
        return line([x * (radius - 0.9), y * (radius - 0.9)], [x * (radius + 0.3), y * (radius + 0.3)], 0.16, {rgb: WHITE});
    });
    return [disc(0, 0, radius, {rgb: WHITE, opacity: 0.1}), ring(0, 0, radius, PIXEL_UNITS, {rgb: WHITE}), ...marks];
}

const DRAWINGS: Readonly<Record<EffectLook, EffectDrawing>> = {
    flash: {frames: 3, variants: 2, sizeUnits: 8, pointed: true, ownColours: true, unfading: true, draw: drawFlash},
    glow: {frames: 1, variants: 1, sizeUnits: 16, smooth: true, draw: () => [disc(0, 0, 3, {rgb: WHITE, soft: 4.4, opacity: 0.55})]},
    smoke: {frames: 6, variants: 3, sizeUnits: 5, draw: drawSmoke},
    blast: {frames: 10, variants: 2, sizeUnits: 11, ownColours: true, unfading: true, draw: drawBlast},
    shock: {frames: 7, variants: 1, sizeUnits: 14, draw: progress => [ring(0, 0, 1.2 + progress * 4.8, 0.3 - progress * 0.2, {rgb: WHITE, opacity: 0.8})]},
    ember: {frames: 1, variants: 2, sizeUnits: 2, draw: (_, random) => [disc(0, 0, random.between(0.2, 0.32), {rgb: WHITE})]},
    spark: {frames: 1, variants: 1, sizeUnits: 2.4, pointed: true, draw: () => [line([-0.5, 0], [0.5, 0], 0, {rgb: WHITE})]},
    splinter: {frames: 8, variants: 3, sizeUnits: 2.8, ownColours: true, draw: drawSplinter},
    shard: {frames: 1, variants: 1, sizeUnits: 2.8, ownColours: true, draw: () => [polygon([[SHARD_HALF_UNITS, 0], [0, SHARD_HALF_UNITS * 0.8], [-SHARD_HALF_UNITS, 0], [0, -SHARD_HALF_UNITS * 0.6]], 0, {rgb: STONE_RGB, relief: 0.35})]},
    ring: {frames: 13, variants: 1, sizeUnits: 14, alone: true, draw: drawRing},
    trail: {frames: 1, variants: 1, sizeUnits: 2.4, pointed: true, draw: () => [line([-0.5, 0], [0.4, 0], 0.3, {rgb: WHITE, opacity: 0.45}), line([-0.4, 0], [0.4, 0], 0.1, {rgb: WHITE, opacity: 0.8})]},
};

export const EFFECT_LOOKS = Object.values(EffectLook);

export function drawnEffect(look: EffectLook, pixelsPerUnit: number): SpriteAnimation {
    const {frames, variants, sizeUnits, smooth, draw} = DRAWINGS[look], durationsMs = new Array<number>(frames).fill(FRAME_MS);
    const drawnFrame = (variant: number, frame: number, turnRad: number): SpriteImage => {
        const canvas = new ArtCanvas(sizeUnits, sizeUnits, pixelsPerUnit);
        paintParts(canvas, draw(frames === WHOLE ? 0 : frame / (frames - WHOLE), variantRandom(variant)), {...smooth === true ? SMOOTH_FRAME : PLAIN_FRAME, turnRad});
        return canvas.toTrimmedImage();
    };
    const turnableFrame = (variant: number, frame: number): SpriteImage => {
        const image = drawnFrame(variant, frame, NOT_TURNED);
        drawTurnsOf(image, turnRad => drawnFrame(variant, frame, turnRad));
        return image;
    };
    return new SpriteAnimation(Array.from({length: variants}, (_, variant) => new SpriteAnimationClip(`${variant}`, durationsMs.map((_ms, frame) => turnableFrame(variant, frame)), durationsMs, LoopMode.Once)));
}

export function finerLayer(layer: EffectLayer, look: EffectLook, frames: SpriteAnimation): EffectLayer {
    const {pointed, alone, ownColours, unfading} = DRAWINGS[look];
    return {
        ...layer, frames,
        ...(pointed === true ? {turn: ALONG_FLIGHT} : {}),
        ...(alone === true ? {burst: ONE_PARTICLE, start: undefined} : {}),
        ...(ownColours === true ? {colors: [Color.WHITE], endColor: undefined} : {}),
        ...(unfading === true ? {opacityOverLife: undefined} : {}),
    };
}
