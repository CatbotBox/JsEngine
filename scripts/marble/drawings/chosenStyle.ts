import {CLEAN_STYLE, PIXEL_ART_STYLE} from "./picture";
import type {DrawingStyle} from "./picture";

const PIXEL_ART_FLAG = "--pixel-art";

export function chosenStyle(): DrawingStyle {
    return process.argv.includes(PIXEL_ART_FLAG) ? PIXEL_ART_STYLE : CLEAN_STYLE;
}
