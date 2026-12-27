import type {Color} from "../../engine/rendering/color";
import type {Material} from "../../engine/rendering/3d/material";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {
    MATERIAL_DIFFUSE_OFFSET,
    MATERIAL_EMISSIVE_OFFSET,
    MATERIAL_SHININESS_OFFSET,
    MATERIAL_SPECULAR_CUTOFF_OFFSET,
    MATERIAL_SPECULAR_OFFSET,
    MATERIAL_TEXTURED,
    MATERIAL_TEXTURED_OFFSET,
    MATERIAL_UNTEXTURED,
} from "./shaders/basicLitShader";

const OPAQUE_ALPHA = 1;
const NO_SPECULAR_COLOR = 0;
const NEGLIGIBLE_SPECULAR = 0.005;
const NO_SPECULAR_CUTOFF = 2;

function writeRgb(out: Float32Array, offset: number, rgb: Color): void {
    out[offset] = ((rgb >> RED_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX;
    out[offset + 1] = ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) / CHANNEL_MAX;
    out[offset + 2] = (rgb & CHANNEL_MASK) / CHANNEL_MAX;
}

export function specularCutoffOf(material: Material): number {
    return material.specularColor === NO_SPECULAR_COLOR ? NO_SPECULAR_CUTOFF : Math.pow(NEGLIGIBLE_SPECULAR, 1 / material.shininess);
}

export function packMaterial(material: Material, texturesEnabled: boolean, out: Float32Array): void {
    out.fill(0);
    writeRgb(out, MATERIAL_DIFFUSE_OFFSET, material.diffuseColor);
    out[MATERIAL_DIFFUSE_OFFSET + 3] = OPAQUE_ALPHA;
    writeRgb(out, MATERIAL_EMISSIVE_OFFSET, material.emissiveColor);
    writeRgb(out, MATERIAL_SPECULAR_OFFSET, material.specularColor);
    out[MATERIAL_SHININESS_OFFSET] = material.shininess;
    out[MATERIAL_TEXTURED_OFFSET] = texturesEnabled && material.diffuseTexture !== undefined ? MATERIAL_TEXTURED : MATERIAL_UNTEXTURED;
    out[MATERIAL_SPECULAR_CUTOFF_OFFSET] = specularCutoffOf(material);
}
