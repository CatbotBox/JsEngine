import type {DecodedImage} from "@jsengine/engine/assets";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {TextColor} from "@jsengine/engine/rendering";
import {imageHeightUnits, imageWidthUnits, parsedHexColor} from "@jsengine/engine/ui";
import type {UiTreeRowBadge} from "@jsengine/engine/ui";
import type {FileTypeIcon} from "../../model/fileTypeIcons";

export interface ThumbnailBox {
    readonly width: number;
    readonly height: number;
}

export const THUMBNAIL_WIDTH_UNITS = 10;
export const THUMBNAIL_HEIGHT_UNITS = 3;
export const BADGE_FOREGROUND = TextColor.packedRgb(0xe8edf5);

const SMALLEST_UNITS = 1;
const FALLBACK_BADGE_RGB = 0x2a3445;

export function badgeBackgroundOf(icon: FileTypeIcon): TextColor {
    return TextColor.packedRgb(parsedHexColor(icon.background) ?? FALLBACK_BADGE_RGB);
}

export function treeBadgeOf(icon: FileTypeIcon, foreground: TextColor): UiTreeRowBadge {
    return {text: icon.text, foreground, background: badgeBackgroundOf(icon)};
}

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
