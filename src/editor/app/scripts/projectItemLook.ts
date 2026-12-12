import type {DecodedImage} from "@jsengine/engine/assets";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {TextColor} from "@jsengine/engine/rendering";
import {imageHeightUnits, imageWidthUnits} from "@jsengine/engine/ui";
import type {ProjectItemKind} from "../../model/projectFiles";

export interface ThumbnailBox {
    readonly width: number;
    readonly height: number;
}

export const THUMBNAIL_WIDTH_UNITS = 10;
export const THUMBNAIL_HEIGHT_UNITS = 3;
export const BADGE_FOREGROUND = TextColor.packedRgb(0xe8edf5);

const SMALLEST_UNITS = 1;

export const BADGE_BACKGROUNDS: Readonly<Record<ProjectItemKind, TextColor>> = {
    folder: TextColor.packedRgb(0x5a4a1f),
    scene: TextColor.packedRgb(0x1f4a6b),
    prefab: TextColor.packedRgb(0x24508a),
    dataAsset: TextColor.packedRgb(0x1f5a55),
    mesh: TextColor.packedRgb(0x4a2d6b),
    image: TextColor.packedRgb(0x2d5a3a),
    pattern: TextColor.packedRgb(0x3a5a2d),
    spriteAnimation: TextColor.packedRgb(0x5a2d4a),
    textAnimation: TextColor.packedRgb(0x5a2d4a),
    audio: TextColor.packedRgb(0x2a3445),
    curve: TextColor.packedRgb(0x1f3f6b),
    blueprint: TextColor.packedRgb(0x6b4a1f),
    code: TextColor.packedRgb(0x6b4a1f),
    other: TextColor.packedRgb(0x2a3445),
};

const sprites = new WeakMap<DecodedImage, SpriteImage>();

export function thumbnailSpriteOf(image: DecodedImage): SpriteImage {
    let sprite = sprites.get(image);
    if (sprite === undefined) sprites.set(image, sprite = SpriteImage.fromPixels(image.width, image.height, image.rgba));
    return sprite;
}

export function thumbnailBoxOf(image: DecodedImage): ThumbnailBox {
    const naturalWidth = Math.max(SMALLEST_UNITS, imageWidthUnits(image.width)), naturalHeight = Math.max(SMALLEST_UNITS, imageHeightUnits(image.height));
    const scale = Math.min(THUMBNAIL_WIDTH_UNITS / naturalWidth, THUMBNAIL_HEIGHT_UNITS / naturalHeight);
    return {
        width: Math.max(SMALLEST_UNITS, Math.round(imageWidthUnits(image.width) * scale)),
        height: Math.max(SMALLEST_UNITS, Math.round(imageHeightUnits(image.height * scale))),
    };
}
