export const PARTICLE_EFFECT_TYPE_NAME = "ParticleEffect";

interface LayerFields {
    readonly mesh?: unknown;
}

function layersIn(effectFields: unknown): readonly LayerFields[] {
    const layers = (effectFields as {readonly layers?: unknown} | null)?.layers;
    return Array.isArray(layers) ? layers as readonly LayerFields[] : [];
}

function hasMesh({mesh}: LayerFields): boolean {
    return mesh !== undefined && mesh !== null;
}

export function particleEffectShowsMeshes(effectFields: unknown): boolean {
    return layersIn(effectFields).some(hasMesh);
}

export function particleEffectShowsPictures(effectFields: unknown): boolean {
    return layersIn(effectFields).some(layer => !hasMesh(layer));
}
