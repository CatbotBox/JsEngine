import {Resource} from "@jsengine/engine/core";
import {SpriteImage} from "@jsengine/engine/rendering/2d";

const RGBA_BYTES = 4;
const UNSCALED = 1;

function enlarged(image: SpriteImage, scale: number): SpriteImage {
    const width = image.sizeX * scale, height = image.sizeY * scale, source = image.rgba, rgba = new Uint8Array(width * height * RGBA_BYTES);
    for (let y = 0; y < height; y++) {
        const sourceRow = Math.floor(y / scale) * image.sizeX;
        for (let x = 0; x < width; x++) {
            const from = (sourceRow + Math.floor(x / scale)) * RGBA_BYTES, to = (y * width + x) * RGBA_BYTES;
            for (let channel = 0; channel < RGBA_BYTES; channel++) rgba[to + channel] = source[from + channel];
        }
    }
    return SpriteImage.fromPixels(width, height, rgba);
}

export class ShipPreviewImages extends Resource {
    private readonly _enlarged = new WeakMap<SpriteImage, SpriteImage>();

    public enlargedOf(image: SpriteImage, scale: number): SpriteImage {
        if (scale <= UNSCALED) return image;
        const cached = this._enlarged.get(image);
        if (cached !== undefined && cached.sizeX === image.sizeX * scale) return cached;
        const created = enlarged(image, scale);
        this._enlarged.set(image, created);
        return created;
    }
}
