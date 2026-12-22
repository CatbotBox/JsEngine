import {CHANNELS} from "./picture";

const NEIGHBOR_STEPS = [-1, 0, 1];

export function withoutSpecks(pixels: Float32Array, width: number, height: number): Float32Array {
    const neighbors = NEIGHBOR_STEPS.flatMap(down => NEIGHBOR_STEPS.map(across => ({across, down}))).filter(({across, down}) => across !== 0 || down !== 0);
    return pixels.map((value, index) => {
        const pixel = Math.floor(index / CHANNELS), channel = index % CHANNELS;
        const x = pixel % width, y = Math.floor(pixel / width);
        let brightest = 0, second = 0;
        for (const {across, down} of neighbors) {
            const nearX = x + across, nearY = y + down;
            if (nearX < 0 || nearX >= width || nearY < 0 || nearY >= height) continue;
            const near = pixels[(nearY * width + nearX) * CHANNELS + channel];
            if (near > brightest) {
                second = brightest;
                brightest = near;
            } else if (near > second) second = near;
        }
        return Math.min(value, second);
    });
}
