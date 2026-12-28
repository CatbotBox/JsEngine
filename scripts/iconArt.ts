import {Color} from "../src/engine/rendering";
import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../src/engine/rendering/packedRgb";
import type {SpriteImage} from "../src/engine/rendering/2d";
import type {SquareImage} from "../src/toolchain/build/squareImage";
import {ALPHA, OPAQUE_ALPHA, RGBA_CHANNELS} from "./appIconDrawing";

export type ArtPicture = Pick<SpriteImage, "sizeX" | "sizeY" | "rgba">;

export interface ArtPoint {
    readonly x: number;
    readonly y: number;
}

export interface StampStyle {
    readonly tint: Color;
    readonly opacity: number;
}

export const PLAIN_STAMP: StampStyle = {tint: Color.WHITE, opacity: 1};

const HALF = 0.5;
const BLUE_SHIFT = 0;
const TINT_SHIFTS: readonly number[] = [RED_SHIFT, GREEN_SHIFT, BLUE_SHIFT];

export function stampOnArt(picture: ArtPicture, sprite: ArtPicture, middle: ArtPoint, {tint, opacity}: StampStyle): void {
    const left = Math.round(middle.x + (picture.sizeX - sprite.sizeX) * HALF), top = Math.round(middle.y + (picture.sizeY - sprite.sizeY) * HALF);
    for (let row = Math.max(0, -top); row < Math.min(sprite.sizeY, picture.sizeY - top); row++) {
        for (let column = Math.max(0, -left); column < Math.min(sprite.sizeX, picture.sizeX - left); column++) {
            const from = (row * sprite.sizeX + column) * RGBA_CHANNELS, to = ((row + top) * picture.sizeX + column + left) * RGBA_CHANNELS;
            const cover = sprite.rgba[from + ALPHA] / OPAQUE_ALPHA * opacity;
            TINT_SHIFTS.forEach((shift, channel) => {
                const tinted = sprite.rgba[from + channel] * (tint >> shift & CHANNEL_MASK) / CHANNEL_MASK;
                picture.rgba[to + channel] = Math.round(picture.rgba[to + channel] * (1 - cover) + tinted * cover);
            });
        }
    }
}

export function enlargedArt(art: ArtPicture, sizePx: number, screenPxPerArtPx: number): SquareImage {
    const rgba = new Uint8Array(sizePx * sizePx * RGBA_CHANNELS), artPx = (px: number): number => Math.floor((px - sizePx * HALF) / screenPxPerArtPx) + art.sizeX * HALF;
    for (let y = 0; y < sizePx; y++) {
        for (let x = 0; x < sizePx; x++) {
            const from = (artPx(y) * art.sizeX + artPx(x)) * RGBA_CHANNELS;
            rgba.set(art.rgba.subarray(from, from + RGBA_CHANNELS), (y * sizePx + x) * RGBA_CHANNELS);
        }
    }
    return {sizePx, rgba};
}
