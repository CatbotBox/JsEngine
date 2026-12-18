import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {decodeBase64} from "@jsengine/engine/scene";
import type {BuiltInPicture} from "../../model/fileTypePictures";
import {FILE_ICON_PICTURE_ALPHAS} from "./fileIconPictureAlphas";
import {FILE_ICON_PICTURE_PX} from "./fileIconPictureSizes";
import type {FileIconPictureSize} from "./fileIconPictureSizes";

const RGBA_CHANNELS = 4;
const ALPHA_CHANNEL = 3;
const WHITE = 255;

const sprites = new Map<string, SpriteImage | undefined>();

function whiteSpriteOf(alphas: Uint8Array, sizePx: number): SpriteImage | undefined {
    if (alphas.length !== sizePx * sizePx) return undefined;
    const rgba = new Uint8Array(alphas.length * RGBA_CHANNELS).fill(WHITE);
    alphas.forEach((alpha, pixel) => rgba[pixel * RGBA_CHANNELS + ALPHA_CHANNEL] = alpha);
    return SpriteImage.fromPixels(sizePx, sizePx, rgba);
}

export function builtInPictureSprite(picture: BuiltInPicture, size: FileIconPictureSize): SpriteImage | undefined {
    const key = `${size}:${picture}`;
    if (sprites.has(key)) return sprites.get(key);
    const encoded = FILE_ICON_PICTURE_ALPHAS[size][picture];
    const sprite = encoded === undefined ? undefined : whiteSpriteOf(decodeBase64(encoded), FILE_ICON_PICTURE_PX[size]);
    sprites.set(key, sprite);
    return sprite;
}
