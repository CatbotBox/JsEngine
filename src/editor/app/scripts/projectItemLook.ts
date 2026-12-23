import type {DecodedImage} from "@jsengine/engine/assets";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {CHANNEL_MASK, CHANNEL_MAX, GREEN_SHIFT, RED_SHIFT, TextColor, WHITE_RGB} from "@jsengine/engine/rendering";
import {imageHeightUnits, imageWidthUnits, parsedHexColor} from "@jsengine/engine/ui";
import type {UiImage, UiSize, UiTreeRowBadge} from "@jsengine/engine/ui";
import type {FileTypeIcon} from "../../model/fileTypeIcons";
import {isBuiltInPicture} from "../../model/fileTypePictures";
import type {BuiltInPicture} from "../../model/fileTypePictures";
import type {ProjectPanel} from "../../model/projectPanel";
import {cssPxAcross, cssPxDown} from "./editorCssLengths";
import {builtInPictureSprite} from "./fileIconPictures";
import {FILE_ICON_PICTURE_PX} from "./fileIconPictureSizes";
import type {FileIconPictureSize} from "./fileIconPictureSizes";

export interface ThumbnailBox {
    readonly width: number;
    readonly height: number;
}

export interface PictureBox {
    readonly size: FileIconPictureSize;
    readonly width: number;
    readonly height: number;
}

export interface ShownPicture {
    readonly image: SpriteImage;
    readonly tint: number;
    readonly width: number;
    readonly height: number;
}

export type ProjectImageOf = (path: string) => DecodedImage | undefined;

const THUMBNAIL_BOX: ThumbnailBox = {width: 10, height: 3};
export const BADGE_FOREGROUND = TextColor.packedRgb(0xe8edf5);
export const DARK_BADGE_FOREGROUND = TextColor.packedRgb(0x15181d);
export const NO_PROJECT_IMAGES: ProjectImageOf = () => undefined;

const SMALLEST_UNITS = 1;
const NO_BADGE_TEXT = "";
const FALLBACK_ICON_RGB = 0xa3adbb;
const RED_WEIGHT = 0.299;
const GREEN_WEIGHT = 0.587;
const BLUE_WEIGHT = 0.114;
const LIGHT_BACKGROUND_BRIGHTNESS = 0.55;
const MISSING_PROJECT_PICTURE: BuiltInPicture = "file-image";
const MISSING_BUILT_IN_PICTURE: BuiltInPicture = "file";

export function pictureBoxOf(size: FileIconPictureSize): PictureBox {
    const px = FILE_ICON_PICTURE_PX[size];
    return {size, width: cssPxAcross(px), height: cssPxDown(px)};
}

export function iconRgbOf(icon: FileTypeIcon): number {
    return parsedHexColor(icon.color) ?? FALLBACK_ICON_RGB;
}

function brightnessOf(rgb: number): number {
    const red = (rgb >> RED_SHIFT) & CHANNEL_MASK, green = (rgb >> GREEN_SHIFT) & CHANNEL_MASK, blue = rgb & CHANNEL_MASK;
    return (RED_WEIGHT * red + GREEN_WEIGHT * green + BLUE_WEIGHT * blue) / CHANNEL_MAX;
}

export function badgeBackgroundOf(icon: FileTypeIcon): TextColor {
    return TextColor.packedRgb(iconRgbOf(icon));
}

export function badgeForegroundOf(icon: FileTypeIcon): TextColor {
    return brightnessOf(iconRgbOf(icon)) > LIGHT_BACKGROUND_BRIGHTNESS ? DARK_BADGE_FOREGROUND : BADGE_FOREGROUND;
}

export function projectImagesOf(panelOrNone: ProjectPanel | undefined, arrived: () => void): ProjectImageOf {
    if (panelOrNone === undefined) return NO_PROJECT_IMAGES;
    return path => {
        const entry = panelOrNone.fileEntry(path);
        if (entry === undefined) return undefined;
        const thumbnail = panelOrNone.thumbnails.peek(entry);
        if (thumbnail === undefined) void panelOrNone.thumbnails.request(entry).then(arrived);
        return thumbnail?.kind === "image" ? thumbnail.image : undefined;
    };
}

function fittedPicture(image: SpriteImage, tint: number, box: PictureBox): ShownPicture {
    const naturalWidth = Math.max(Number.MIN_VALUE, imageWidthUnits(image.sizeX)), naturalHeight = Math.max(Number.MIN_VALUE, imageHeightUnits(image.sizeY));
    const scale = Math.min(box.width / naturalWidth, box.height / naturalHeight);
    return {image, tint, width: naturalWidth * scale, height: naturalHeight * scale};
}

function builtInPictureOf(picture: BuiltInPicture, tint: number, box: PictureBox): ShownPicture | undefined {
    const image = builtInPictureSprite(picture, box.size) ?? builtInPictureSprite(MISSING_BUILT_IN_PICTURE, box.size);
    return image === undefined ? undefined : fittedPicture(image, tint, box);
}

export function filePictureOf(icon: FileTypeIcon, box: PictureBox, projectImageOf: ProjectImageOf): ShownPicture | undefined {
    const tint = iconRgbOf(icon);
    if (isBuiltInPicture(icon.picture)) return builtInPictureOf(icon.picture, tint, box);
    const image = projectImageOf(icon.picture);
    return image === undefined ? builtInPictureOf(MISSING_PROJECT_PICTURE, tint, box) : fittedPicture(thumbnailSpriteOf(image), WHITE_RGB, box);
}

export function showPictureIn(image: UiImage | undefined, size: UiSize | undefined, picture: ShownPicture | undefined): void {
    if (image === undefined || size === undefined) return;
    const sprite = picture?.image;
    if (image.image !== sprite) image.image = sprite;
    if (picture === undefined) return;
    if (image.tint !== picture.tint) image.tint = picture.tint;
    if (size.width !== picture.width) size.width = picture.width;
    if (size.height !== picture.height) size.height = picture.height;
}

export function treeBadgeOf(picture: ShownPicture): UiTreeRowBadge {
    return {text: NO_BADGE_TEXT, foreground: TextColor.DEFAULT, background: TextColor.DEFAULT, pictureOrNone: picture};
}

const sprites = new WeakMap<DecodedImage, SpriteImage>();

export function thumbnailSpriteOf(image: DecodedImage): SpriteImage {
    let sprite = sprites.get(image);
    if (sprite === undefined) sprites.set(image, sprite = SpriteImage.fromPixels(image.width, image.height, image.rgba));
    return sprite;
}

export function thumbnailBoxOf(image: DecodedImage, available: ThumbnailBox = THUMBNAIL_BOX): ThumbnailBox {
    const naturalWidth = Math.max(SMALLEST_UNITS, imageWidthUnits(image.width)), naturalHeight = Math.max(SMALLEST_UNITS, imageHeightUnits(image.height));
    const scale = Math.min(available.width / naturalWidth, available.height / naturalHeight);
    return {
        width: Math.max(SMALLEST_UNITS, Math.round(imageWidthUnits(image.width) * scale)),
        height: Math.max(SMALLEST_UNITS, Math.round(imageHeightUnits(image.height * scale))),
    };
}
