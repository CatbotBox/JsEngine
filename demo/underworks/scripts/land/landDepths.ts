const LAND_DEPTH = 3;
const FARTHEST_CROWN_DEPTH = 0.95;
const CROWN_DEPTH_RANGE = 0.35;
const DEEPEST_Y_UNITS = 1600;
const ROOF_DEPTH = 0.55;
const ROOF_TRIM_DEPTH = 0.54;

export const LandDepths = {Land: LAND_DEPTH, Roof: ROOF_DEPTH, RoofTrim: ROOF_TRIM_DEPTH} as const;

export function crownDepthAt(footYUnits: number): number {
    return FARTHEST_CROWN_DEPTH - Math.min(1, Math.max(0, footYUnits / DEEPEST_Y_UNITS)) * CROWN_DEPTH_RANGE;
}
