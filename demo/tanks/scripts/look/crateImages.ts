import {WHITE_RGB} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {silhouetteOf} from "./pixelCanvas";

const RGBA_BYTES = 4;
const SIDES = 2;

function shiftedImage(image: SpriteImage, offsetPixels: number): SpriteImage {
    const margin = Math.abs(offsetPixels), width = image.sizeX + margin * SIDES, left = margin + offsetPixels;
    const rgba = new Uint8Array(width * image.sizeY * RGBA_BYTES);
    for (let y = 0; y < image.sizeY; y++) {
        const from = y * image.sizeX * RGBA_BYTES;
        rgba.set(image.rgba.subarray(from, from + image.sizeX * RGBA_BYTES), (y * width + left) * RGBA_BYTES);
    }
    return SpriteImage.fromPixels(width, image.sizeY, rgba);
}

export class CrateImages {
    private readonly _rests = new WeakMap<SpriteImage, SpriteImage>();
    private readonly _flashes = new WeakMap<SpriteImage, SpriteImage>();
    private readonly _shifted = new WeakMap<SpriteImage, Map<number, SpriteImage>>();

    public restOf(image: SpriteImage): SpriteImage {
        return this._rests.get(image) ?? image;
    }

    public flashOf(rest: SpriteImage): SpriteImage {
        let flash = this._flashes.get(rest);
        if (flash === undefined) {
            flash = silhouetteOf(rest, WHITE_RGB);
            this._flashes.set(rest, flash);
            this._rests.set(flash, rest);
        }
        return flash;
    }

    public shiftedOf(image: SpriteImage, offsetPixels: number): SpriteImage {
        let byOffset = this._shifted.get(image);
        if (byOffset === undefined) {
            byOffset = new Map();
            this._shifted.set(image, byOffset);
        }
        let shifted = byOffset.get(offsetPixels);
        if (shifted === undefined) {
            shifted = shiftedImage(image, offsetPixels);
            byOffset.set(offsetPixels, shifted);
            this._rests.set(shifted, this.restOf(image));
        }
        return shifted;
    }
}
