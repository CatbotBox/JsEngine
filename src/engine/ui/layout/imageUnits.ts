import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../rendering/screenUnits";

export function imageWidthUnits(sizeX: number): number {
    return sizeX;
}

export function imageHeightUnits(sizeY: number): number {
    return sizeY / SCREEN_UNIT_HEIGHT_PER_WIDTH;
}
