import {PathTracer} from "./pathTracer";
import {hashOf, Random} from "./random";
import {Lens} from "./world";

export const PICTURE_WIDTH = 512;
export const PICTURE_HEIGHT = 256;
export const CHANNELS = 3;
export const VIEW_ASPECT = 2.25;

const DEGREES = Math.PI / 180;
const VIEW_PITCH = 70 * DEGREES;
const HALF_VIEW_TANGENT = Math.tan(55 * DEGREES / 2);
const TWO_PI = 2 * Math.PI;
const SPIRAL_X = 0.7548776662466927;
const SPIRAL_Y = 0.5698402909980532;
const LENS_SPIRAL_X = 0.8191725133961645;
const LENS_SPIRAL_Y = 0.6710436067037893;

export function renderRow(tracer: PathTracer, lens: Lens, row: number, samples: number, seed: number): Float32Array {
    const pixels = new Float32Array(PICTURE_WIDTH * CHANNELS);
    const random = new Random(0);
    const sine = Math.sin(VIEW_PITCH), cosine = Math.cos(VIEW_PITCH);
    const eyeY = lens.distance * sine, eyeZ = lens.distance * cosine;
    for (let column = 0; column < PICTURE_WIDTH; column++) {
        random.reseed(hashOf(column, row, seed));
        const shiftX = random.next(), shiftY = random.next(), lensShiftX = random.next(), lensShiftY = random.next();
        let red = 0, green = 0, blue = 0;
        for (let sample = 0; sample < samples; sample++) {
            const across = (2 * (column + (shiftX + sample * SPIRAL_X) % 1) / PICTURE_WIDTH - 1) * HALF_VIEW_TANGENT * VIEW_ASPECT;
            const up = (1 - 2 * (row + (shiftY + sample * SPIRAL_Y) % 1) / PICTURE_HEIGHT) * HALF_VIEW_TANGENT;
            const lensRadius = lens.apertureRadius * Math.sqrt((lensShiftX + sample * LENS_SPIRAL_X) % 1);
            const lensAngle = TWO_PI * ((lensShiftY + sample * LENS_SPIRAL_Y) % 1);
            const lensAcross = lensRadius * Math.cos(lensAngle), lensUp = lensRadius * Math.sin(lensAngle);
            const aimAcross = across * lens.focusDistance - lensAcross, aimUp = up * lens.focusDistance - lensUp;
            const dy = -lens.focusDistance * sine + aimUp * cosine, dz = -lens.focusDistance * cosine - aimUp * sine;
            const scale = 1 / Math.sqrt(aimAcross * aimAcross + dy * dy + dz * dz);
            tracer.trace(lensAcross, eyeY + lensUp * cosine, eyeZ - lensUp * sine, aimAcross * scale, dy * scale, dz * scale, random);
            red += tracer.red;
            green += tracer.green;
            blue += tracer.blue;
        }
        pixels[column * CHANNELS] = red / samples;
        pixels[column * CHANNELS + 1] = green / samples;
        pixels[column * CHANNELS + 2] = blue / samples;
    }
    return pixels;
}
