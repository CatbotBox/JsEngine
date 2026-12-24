export const PARTICLE_EFFECT_TYPE_NAME = "ParticleEffect";

export interface LayerFields {
    readonly mesh?: unknown;
    readonly facesCamera?: unknown;
}

function layersIn(effectFields: unknown): readonly LayerFields[] {
    const layers = (effectFields as {readonly layers?: unknown} | null)?.layers;
    return Array.isArray(layers) ? layers as readonly LayerFields[] : [];
}

export function isMeshInSpace({mesh, facesCamera}: LayerFields): boolean {
    return facesCamera === true || mesh !== undefined && mesh !== null;
}

export function particleEffectShowsMeshes(effectFields: unknown): boolean {
    return layersIn(effectFields).some(isMeshInSpace);
}

export function particleEffectShowsPictures(effectFields: unknown): boolean {
    return layersIn(effectFields).some(layer => !isMeshInSpace(layer));
}
