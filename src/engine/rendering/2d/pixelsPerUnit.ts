import type {SceneJsonObject} from "../../scene/sceneDocument";

export const DEFAULT_PIXELS_PER_UNIT = 1;
export const PIXELS_PER_UNIT_KEY = "pixelsPerUnit";
export const PIXELS_PER_UNIT_EXPECTATION = "a finite number above 0";

const NO_PIXELS_PER_UNIT = 0;

export type PixelsPerUnitErrorOf = (key: string, expectation: string, actual: unknown) => Error;

export function isPixelsPerUnit(value: unknown): value is number {
    return typeof value === "number" && Number.isFinite(value) && value > NO_PIXELS_PER_UNIT;
}

export function decodePixelsPerUnit(json: SceneJsonObject, errorOf: PixelsPerUnitErrorOf): number {
    const value = json[PIXELS_PER_UNIT_KEY];
    if (value === undefined) return DEFAULT_PIXELS_PER_UNIT;
    if (!isPixelsPerUnit(value)) throw errorOf(PIXELS_PER_UNIT_KEY, PIXELS_PER_UNIT_EXPECTATION, value);
    return value;
}

export function pixelsPerUnitMember(pixelsPerUnit: number | undefined): {readonly pixelsPerUnit?: number} {
    return pixelsPerUnit === undefined || pixelsPerUnit === DEFAULT_PIXELS_PER_UNIT ? {} : {[PIXELS_PER_UNIT_KEY]: pixelsPerUnit};
}
