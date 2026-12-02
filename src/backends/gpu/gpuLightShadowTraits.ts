import {
    LIGHT_CASTS_NO_SHADOWS,
    LIGHT_KIND_DIRECTIONAL,
    LIGHT_KIND_POINT,
    LIGHT_KIND_RECT,
    LIGHT_KIND_SPHERE,
    LIGHT_KIND_SPOT,
    LIGHT_KIND_TUBE,
    VEC3_FLOATS,
} from "../../engine/rendering/3d/lighting/sceneLights";
import type {SceneLights} from "../../engine/rendering/3d/lighting/sceneLights";

const FULL_CONE_COSINE = 1;
const NO_EMITTER_RADIUS = 0;

export function usesCubeShadow(kind: number): boolean {
    return kind === LIGHT_KIND_POINT || kind === LIGHT_KIND_SPHERE || kind === LIGHT_KIND_TUBE || kind === LIGHT_KIND_RECT;
}

export function shadowReachOf(lights: SceneLights, index: number): number {
    const kind = lights.kind[index], range = lights.range[index];
    if (kind === LIGHT_KIND_SPHERE) return range + lights.radius[index];
    if (kind === LIGHT_KIND_TUBE) return range + lights.radius[index] + lights.extentX[index];
    if (kind === LIGHT_KIND_RECT) return range + Math.hypot(lights.extentX[index], lights.extentY[index]);
    return range;
}

export function shadowEmitterRadiusOf(lights: SceneLights, index: number): number {
    const kind = lights.kind[index];
    return kind === LIGHT_KIND_SPHERE || kind === LIGHT_KIND_TUBE ? lights.radius[index] : NO_EMITTER_RADIUS;
}

function hasDirection(lights: SceneLights, index: number): boolean {
    const d = index * VEC3_FLOATS;
    return Math.hypot(lights.direction[d], lights.direction[d + 1], lights.direction[d + 2]) > 0;
}

export function canCastShadows(lights: SceneLights, index: number): boolean {
    if (lights.castsShadows[index] === LIGHT_CASTS_NO_SHADOWS) return false;
    const kind = lights.kind[index];
    if (kind === LIGHT_KIND_DIRECTIONAL) return hasDirection(lights, index);
    const p = index * VEC3_FLOATS;
    const reach = shadowReachOf(lights, index);
    if (!Number.isFinite(lights.position[p] + lights.position[p + 1] + lights.position[p + 2]) || !(reach > 0) || !Number.isFinite(reach)) return false;
    if (kind === LIGHT_KIND_SPOT) return lights.coneCosOuter[index] < FULL_CONE_COSINE && hasDirection(lights, index);
    return true;
}
