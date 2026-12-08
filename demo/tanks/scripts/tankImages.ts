import {Resource} from "@jsengine/engine/core";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {DIRECTIONS, directionXOf, directionYOf} from "./directions";

const IMAGE_PIXELS = 9;
const CENTRE_PIXEL = 4;
const HULL_HALF_PIXELS = 2;
const BARREL_REACH_PIXELS = 4;
const HULL_SHADE = 0x90;
const BARREL_SHADE = 0xff;
const OPAQUE = 0xff;
const RGBA_BYTES = 4;
const RED = 0;
const GREEN = 1;
const BLUE = 2;
const ALPHA = 3;

function paint(rgba: Uint8Array, x: number, y: number, shade: number): void {
    const at = (y * IMAGE_PIXELS + x) * RGBA_BYTES;
    rgba[at + RED] = shade;
    rgba[at + GREEN] = shade;
    rgba[at + BLUE] = shade;
    rgba[at + ALPHA] = OPAQUE;
}

function tankImageFacing(direction: number): SpriteImage {
    const rgba = new Uint8Array(IMAGE_PIXELS * IMAGE_PIXELS * RGBA_BYTES);
    for (let y = CENTRE_PIXEL - HULL_HALF_PIXELS; y <= CENTRE_PIXEL + HULL_HALF_PIXELS; y++) {
        for (let x = CENTRE_PIXEL - HULL_HALF_PIXELS; x <= CENTRE_PIXEL + HULL_HALF_PIXELS; x++) paint(rgba, x, y, HULL_SHADE);
    }
    for (let reach = 0; reach <= BARREL_REACH_PIXELS; reach++) {
        paint(rgba, CENTRE_PIXEL + Math.round(directionXOf(direction) * reach), CENTRE_PIXEL + Math.round(directionYOf(direction) * reach), BARREL_SHADE);
    }
    return SpriteImage.fromPixels(IMAGE_PIXELS, IMAGE_PIXELS, rgba);
}

export class TankImages extends Resource {
    private readonly _images = Array.from({length: DIRECTIONS}, (_, direction) => tankImageFacing(direction));

    public facing(direction: number): SpriteImage {
        return this._images[direction];
    }
}
