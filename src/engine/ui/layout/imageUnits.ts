import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";

export const UI_IMAGE_PIXELS_PER_UNIT_X = 1;
export const UI_IMAGE_PIXELS_PER_UNIT_Y = SCREEN_UNIT_HEIGHT_PER_WIDTH;

export function imageWidthUnits(sizeX: number): number {
    return sizeX / UI_IMAGE_PIXELS_PER_UNIT_X;
}

export function imageHeightUnits(sizeY: number): number {
    return sizeY / UI_IMAGE_PIXELS_PER_UNIT_Y;
}
