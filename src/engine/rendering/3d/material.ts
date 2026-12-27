import {Texture} from "./texture";
import type {AssetLoadOptions} from "../../platform";
import {Color} from "../color";
import {CHANNEL_MASK, CHANNEL_MAX, clampToByte, GREEN_SHIFT, RED_SHIFT} from "../packedRgb";


export class Material {
    public static readonly DEFAULT_NAME = "default";

    public diffuseTexture?: Texture;
    public specularColor: Color = Color.BLACK;
    public shininess: number = 0;
    public emissiveColor: Color = Color.BLACK;
    public specularTexturePath?: string;
    public specularTexture?: Texture;

    public constructor(
        public readonly name: string = Material.DEFAULT_NAME,
        public diffuseColor: Color = Color.WHITE,
        public diffuseTexturePath?: string,
    ) {
    }

    public static default(): Material {
        return new Material();
    }
}

interface TextureSlot {
    readonly path: "diffuseTexturePath" | "specularTexturePath";
    readonly texture: "diffuseTexture" | "specularTexture";
}

const TEXTURE_SLOTS: readonly TextureSlot[] = [
    {path: "diffuseTexturePath", texture: "diffuseTexture"},
    {path: "specularTexturePath", texture: "specularTexture"},
];

export function loadMaterialTextures(materials: readonly Material[], options: AssetLoadOptions, cache: Map<string, Texture> = new Map()): void {
    const files = options.files;
    for (const material of materials) {
        for (const slot of TEXTURE_SLOTS) {
            const path = material[slot.path];
            if (path === undefined || material[slot.texture] !== undefined) continue;
            let texture = cache.get(path);
            if (texture === undefined) {
                if (!files.exists(path)) {
                    console.warn(`Texture ${path} for material ${material.name} not found; rendering it untextured`);
                    continue;
                }
                texture = Texture.fromFile(path, options);
                cache.set(path, texture);
            }
            material[slot.texture] = texture;
        }
    }
}

export function packRgb(r: number, g: number, b: number): Color {
    return Color.rgb(clampToByte(r * CHANNEL_MAX), clampToByte(g * CHANNEL_MAX), clampToByte(b * CHANNEL_MAX));
}

export function multiplyPackedRgb(a: Color, b: Color): Color {
    const r = (((a >> RED_SHIFT) & CHANNEL_MASK) * ((b >> RED_SHIFT) & CHANNEL_MASK)) / CHANNEL_MAX;
    const g = (((a >> GREEN_SHIFT) & CHANNEL_MASK) * ((b >> GREEN_SHIFT) & CHANNEL_MASK)) / CHANNEL_MAX;
    const bl = ((a & CHANNEL_MASK) * (b & CHANNEL_MASK)) / CHANNEL_MAX;
    return Color.rgb(clampToByte(r), clampToByte(g), clampToByte(bl));
}
