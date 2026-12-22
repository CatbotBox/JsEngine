import {Material, Texture} from "@jsengine/engine/rendering/3d";
import {LIGHT_MAPPED_FLOOR} from "./floorTexturing";
import type {Footprint} from "./footprints";

const TEXELS = 256;
const RGBA_CHANNELS = 4;
const CHANNEL_MAX = 255;
const TEXEL_CENTRE = 0.5;
const FULLY_OPEN = 1;
const FULLY_COVERED = 1;
const WIDE_REACH_TEXELS = 7;
const NARROW_REACH_TEXELS = 2;
const BLUR_PASSES = 2;
const WIDE_SHADE = 0.75;
const NARROW_SHADE = 0.5;

function wallCoverage(walls: readonly Footprint[]): Float32Array {
    const coverage = new Float32Array(TEXELS * TEXELS), {originUnits, spanUnits} = LIGHT_MAPPED_FLOOR;
    const texelsPerUnit = TEXELS / spanUnits;
    const texelOf = (units: number): number =>
        Math.max(0, Math.min(TEXELS, Math.ceil((units - originUnits) * texelsPerUnit - TEXEL_CENTRE)));
    for (const {minX, maxX, minZ, maxZ} of walls) {
        for (let row = texelOf(minZ); row < texelOf(maxZ); row++) {
            coverage.fill(FULLY_COVERED, row * TEXELS + texelOf(minX), row * TEXELS + texelOf(maxX));
        }
    }
    return coverage;
}

function blurredRows(source: Float32Array, reach: number): Float32Array {
    const turned = new Float32Array(source.length), window = reach + reach + 1;
    for (let row = 0; row < TEXELS; row++) {
        let sum = 0;
        for (let column = 0; column < reach; column++) sum += source[row * TEXELS + column];
        for (let column = 0; column < TEXELS; column++) {
            if (column + reach < TEXELS) sum += source[row * TEXELS + column + reach];
            if (column - reach > 0) sum -= source[row * TEXELS + column - reach - 1];
            turned[column * TEXELS + row] = sum / window;
        }
    }
    return turned;
}

function blurred(source: Float32Array, reach: number): Float32Array {
    let current = source;
    for (let pass = 0; pass < BLUR_PASSES; pass++) current = blurredRows(blurredRows(current, reach), reach);
    return current;
}

export function floorLightMap(walls: readonly Footprint[]): Texture {
    const coverage = wallCoverage(walls), wide = blurred(coverage, WIDE_REACH_TEXELS);
    const narrow = blurred(coverage, NARROW_REACH_TEXELS);
    const rgba = new Uint8Array(TEXELS * TEXELS * RGBA_CHANNELS);
    for (let texel = 0; texel < coverage.length; texel++) {
        const openness = (FULLY_OPEN - wide[texel] * WIDE_SHADE) * (FULLY_OPEN - narrow[texel] * NARROW_SHADE);
        const first = texel * RGBA_CHANNELS;
        rgba.fill(Math.round(openness * CHANNEL_MAX), first, first + RGBA_CHANNELS - 1);
        rgba[first + RGBA_CHANNELS - 1] = CHANNEL_MAX;
    }
    return Texture.fromRgba(TEXELS, TEXELS, rgba);
}

export function lightMapped(material: Material, lightMap: Texture): Material {
    return Object.assign(new Material(material.name, material.diffuseColor), {
        diffuseTexture: material.diffuseTexture,
        specularColor: material.specularColor,
        shininess: material.shininess,
        emissiveColor: material.emissiveColor,
        specularTexture: lightMap,
    });
}
