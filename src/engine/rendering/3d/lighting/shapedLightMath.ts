export const AREA_LIGHT_WIDENING_DIVISOR = 3;
export const ROUGHNESS_FROM_SHININESS = 2;
export const SMALLEST_ROUGHNESS = 1e-4;
export const SMALLEST_LIGHT_DISTANCE = 1e-4;
export const SMALLEST_SEGMENT_RAY_SPREAD = 1e-6;
export const SMALLEST_RAY_PLANE_COSINE = 1e-3;

const SMOOTHSTEP_SQUARE_COEFFICIENT = 3;
const SMOOTHSTEP_CUBE_COEFFICIENT = 2;

export function roughnessOfShininess(shininess: number): number {
    return Math.max(Math.sqrt(ROUGHNESS_FROM_SHININESS / (Math.max(shininess, 0) + ROUGHNESS_FROM_SHININESS)), SMALLEST_ROUGHNESS);
}

export function widenedRoughness(roughness: number, halfExtent: number, distance: number): number {
    return saturate(roughness + halfExtent / (AREA_LIGHT_WIDENING_DIVISOR * Math.max(distance, SMALLEST_LIGHT_DISTANCE)));
}

export function rangeFalloff(distanceSquared: number, rangeSquared: number): number {
    if (distanceSquared >= rangeSquared) return 0;
    const falloff = 1 - distanceSquared / rangeSquared;
    return falloff * falloff;
}

export function unitSmoothstep(value: number): number {
    const t = saturate(value);
    return t * t * (SMOOTHSTEP_SQUARE_COEFFICIENT - SMOOTHSTEP_CUBE_COEFFICIENT * t);
}

export function saturate(value: number): number {
    return Math.min(1, Math.max(0, value));
}

export function clamp(value: number, low: number, high: number): number {
    return Math.min(high, Math.max(low, value));
}
