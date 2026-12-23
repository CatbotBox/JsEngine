import {RGBA_BYTES} from "./painter";
import type {Picture} from "./painter";

const FADE_PIXELS = 96;
const FADE_ROWS = 3;
const ALPHA = 3;
const OPAQUE = 255;

export interface EdgeFadeArt {
    readonly name: string;
    readonly darkAtRight: boolean;
}

export const EDGE_FADES: readonly EdgeFadeArt[] = [{name: "fadeLeft", darkAtRight: false}, {name: "fadeRight", darkAtRight: true}];

export function edgeFadePicture({darkAtRight}: EdgeFadeArt): Picture {
    const rgba = new Uint8Array(FADE_PIXELS * FADE_ROWS * RGBA_BYTES);
    for (let y = 0; y < FADE_ROWS; y++) for (let x = 0; x < FADE_PIXELS; x++) {
        const share = x / (FADE_PIXELS - 1), dark = darkAtRight ? share : 1 - share;
        rgba[(y * FADE_PIXELS + x) * RGBA_BYTES + ALPHA] = Math.round(OPAQUE * dark * dark * (3 - 2 * dark));
    }
    return {widthPx: FADE_PIXELS, heightPx: FADE_ROWS, rgba};
}
