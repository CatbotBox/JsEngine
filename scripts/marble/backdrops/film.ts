import {CHANNELS, PICTURE_HEIGHT, PICTURE_WIDTH, VIEW_ASPECT} from "./picture";
import {brighter, displayOf, lumaOf} from "./color";
import {clamp, mix, smoothstep} from "./noise";
import {gaussianBlurred} from "./gaussian";
import {Random} from "./random";
import {withoutSpecks} from "./specks";
import {Grade} from "./world";

const RGBA = 4;
const OPAQUE = 255;
const BYTE_SCALE = 255;
const SHADOW_PIVOT = 0.8;
const SOFTEN_PIXELS = 1.15;
const BLOOM_PIXELS = 9;
const CENTER_HALF_WIDTH = 0.42;
const CENTER_HALF_HEIGHT = 0.62;
const CENTER_CORE = 0.45;
const CENTER_RIM = 1.75;
const VIGNETTE_START = 0.75;
const VIGNETTE_END = 1.5;
const VIGNETTE_SHADE = 0.3;
const CORNER_WEIGHT = 0.4;
const HIGHLIGHT_KNEE = 0.45;
const HIGHLIGHT_WHITENING = 0.75;
const HIGHLIGHT_TINT = [0.76, 0.66, 0.5];
const HIGHLIGHT_ROOM = 0.28;
const EXPOSURE_ROUNDS = 24;
const HIGHEST_EXPOSURE = 64;
const GRAIN = 1.4;
const GRAIN_SEED = 9176;

export function develop(rendered: Float32Array, grade: Grade): Uint8Array {
    const light = withoutSpecks(rendered, PICTURE_WIDTH, PICTURE_HEIGHT);
    const soft = gaussianBlurred(light, PICTURE_WIDTH, PICTURE_HEIGHT, SOFTEN_PIXELS);
    const bloom = gaussianBlurred(light, PICTURE_WIDTH, PICTURE_HEIGHT, BLOOM_PIXELS);
    const graded = new Float32Array(soft.length);
    const keyLuma = lumaOf(grade.key[0], grade.key[1], grade.key[2]);
    const key = brighter(grade.key, 1 / keyLuma);
    const shadowPivot = meanLumaOf(soft) * SHADOW_PIVOT;
    for (let index = 0; index < soft.length; index += CHANNELS) {
        const pixel = index / CHANNELS;
        const shade = shadeAt(pixel % PICTURE_WIDTH, Math.floor(pixel / PICTURE_WIDTH), grade.centerShade);
        const color = [0, 1, 2].map(channel => mix(soft[index + channel], bloom[index + channel], grade.bloomShare));
        const luma = lumaOf(color[0], color[1], color[2]);
        for (let channel = 0; channel < CHANNELS; channel++) {
            const vivid = Math.max(0, mix(luma, color[channel], grade.saturation));
            graded[index + channel] = mix(vivid, luma * key[channel], grade.keyShare * shadowPivot / (shadowPivot + luma)) * shade;
        }
    }
    return printed(graded, exposureFor(graded, grade.meanLuma));
}

function meanLumaOf(pixels: Float32Array): number {
    let sum = 0;
    for (let index = 0; index < pixels.length; index += CHANNELS) sum += lumaOf(pixels[index], pixels[index + 1], pixels[index + 2]);
    return sum * CHANNELS / pixels.length;
}

function shadeAt(column: number, row: number, centerShade: number): number {
    const across = 2 * (column + 0.5) / PICTURE_WIDTH - 1, down = 2 * (row + 0.5) / PICTURE_HEIGHT - 1;
    const center = Math.hypot(across / CENTER_HALF_WIDTH, down / CENTER_HALF_HEIGHT);
    const corner = Math.hypot(across, down * (1 / VIEW_ASPECT + CORNER_WEIGHT));
    return mix(centerShade, 1, smoothstep(CENTER_CORE, CENTER_RIM, center)) * mix(1, VIGNETTE_SHADE, smoothstep(VIGNETTE_START, VIGNETTE_END, corner));
}

function highlightScale(red: number, green: number, blue: number): number {
    const peak = displayOf(Math.max(red, green, blue));
    return peak <= HIGHLIGHT_KNEE ? 1 : (HIGHLIGHT_KNEE + HIGHLIGHT_ROOM * (1 - Math.exp((HIGHLIGHT_KNEE - peak) / HIGHLIGHT_ROOM))) / peak;
}

function exposureFor(graded: Float32Array, meanLuma: number): number {
    let low = 0, high = HIGHEST_EXPOSURE;
    for (let round = 0; round < EXPOSURE_ROUNDS; round++) {
        const exposure = (low + high) / 2;
        let sum = 0;
        for (let index = 0; index < graded.length; index += CHANNELS) {
            const red = graded[index] * exposure, green = graded[index + 1] * exposure, blue = graded[index + 2] * exposure;
            sum += highlightScale(red, green, blue) * lumaOf(displayOf(red), displayOf(green), displayOf(blue));
        }
        if (sum * CHANNELS / graded.length * BYTE_SCALE < meanLuma) low = exposure;
        else high = exposure;
    }
    return low;
}

function printed(graded: Float32Array, exposure: number): Uint8Array {
    const rgba = new Uint8Array(graded.length / CHANNELS * RGBA).fill(OPAQUE);
    const random = new Random(GRAIN_SEED);
    for (let pixel = 0; pixel < graded.length / CHANNELS; pixel++) {
        const base = pixel * CHANNELS;
        const scale = highlightScale(graded[base] * exposure, graded[base + 1] * exposure, graded[base + 2] * exposure);
        const grain = (random.next() + random.next() - 1) * GRAIN;
        for (let channel = 0; channel < CHANNELS; channel++) {
            const display = mix(displayOf(graded[base + channel] * exposure) * scale, HIGHLIGHT_TINT[channel], (1 - scale) * HIGHLIGHT_WHITENING);
            rgba[pixel * RGBA + channel] = Math.round(clamp(display * BYTE_SCALE + grain, 0, BYTE_SCALE));
        }
    }
    return rgba;
}
