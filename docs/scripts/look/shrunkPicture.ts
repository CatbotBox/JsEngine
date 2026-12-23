import {SpriteImage} from "@jsengine/engine/rendering/2d";

const CHANNELS = 4;

export function shrunkPicture(image: SpriteImage, width: number, height: number): SpriteImage {
    const pixels = new Uint8Array(width * height * CHANNELS);
    for (let y = 0; y < height; y++) {
        const top = Math.floor(y * image.sizeY / height), bottom = Math.max(top + 1, Math.floor((y + 1) * image.sizeY / height));
        for (let x = 0; x < width; x++) {
            const left = Math.floor(x * image.sizeX / width), right = Math.max(left + 1, Math.floor((x + 1) * image.sizeX / width));
            for (let channel = 0; channel < CHANNELS; channel++) {
                let sum = 0;
                for (let row = top; row < bottom; row++) for (let column = left; column < right; column++) sum += image.rgba[(row * image.sizeX + column) * CHANNELS + channel];
                pixels[(y * width + x) * CHANNELS + channel] = Math.round(sum / ((bottom - top) * (right - left)));
            }
        }
    }
    return SpriteImage.fromPixels(width, height, pixels);
}
