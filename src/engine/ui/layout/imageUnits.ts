import {SPRITE_PIXELS_PER_SCREEN_UNIT_X, SPRITE_PIXELS_PER_SCREEN_UNIT_Y} from "../../rendering/screenUnits";

export function imageWidthUnits(sizeX: number): number {
    return sizeX / SPRITE_PIXELS_PER_SCREEN_UNIT_X;
}

export function imageHeightUnits(sizeY: number): number {
    return sizeY / SPRITE_PIXELS_PER_SCREEN_UNIT_Y;
}
