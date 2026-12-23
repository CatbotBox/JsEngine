import type {Frame, HexColor, Part} from "../picture";
import {box, moved} from "../shapes";

const PANEL_COLUMNS = 3;
const PANEL_ROWS = 2;
const PANEL_WIDTH = 120;
const PANEL_HEIGHT = 78;
export const SEEN_WIDTH = 256;
export const SEEN_HEIGHT = 144;
const SHADOW_SHIFT = 3;

export const PICTURE_FRAME: Frame = {
    left: (SEEN_WIDTH - PANEL_COLUMNS * PANEL_WIDTH) / 2,
    top: (SEEN_HEIGHT - PANEL_ROWS * PANEL_HEIGHT) / 2,
    width: PANEL_COLUMNS * PANEL_WIDTH,
    height: PANEL_ROWS * PANEL_HEIGHT,
};

export const PANEL_FRAMES: readonly Frame[] = Array.from({length: PANEL_COLUMNS * PANEL_ROWS}, (_, index) => ({
    left: PICTURE_FRAME.left + index % PANEL_COLUMNS * PANEL_WIDTH,
    top: PICTURE_FRAME.top + Math.floor(index / PANEL_COLUMNS) * PANEL_HEIGHT,
    width: PANEL_WIDTH,
    height: PANEL_HEIGHT,
}));

export interface BackdropScene {
    readonly name: string;
    readonly parts: readonly Part[];
}

export function filled(color: HexColor): Part {
    return [box(PICTURE_FRAME.left, PICTURE_FRAME.top, PICTURE_FRAME.width, PICTURE_FRAME.height), color];
}

export function shadowed(shadow: HexColor, parts: readonly Part[]): readonly Part[] {
    return [...parts.map(([shape]): Part => [moved(shape, -SHADOW_SHIFT, SHADOW_SHIFT), shadow]), ...parts];
}
