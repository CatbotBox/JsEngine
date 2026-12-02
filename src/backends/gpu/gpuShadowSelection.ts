import {LIGHT_KIND_DIRECTIONAL, VEC3_FLOATS} from "../../engine/rendering/3d/lighting/sceneLights";
import type {SceneLights} from "../../engine/rendering/3d/lighting/sceneLights";
import {canCastShadows, shadowReachOf, usesCubeShadow} from "./gpuLightShadowTraits";

export const SELECTED_SCORE_BONUS = 0.25;
const DIRECTIONAL_TIER = 0;
const POSITIONAL_TIER = 1;
const DIRECTIONAL_SCORE = 0;
const NOT_SELECTED = 0;
const SELECTED = 1;
const INITIAL_CAPACITY = 8;
const GROWTH_FACTOR = 2;

export class GpuShadowSelection {
    private _selected = new Int32Array(INITIAL_CAPACITY);
    private _count = 0;
    private candidates = new Int32Array(INITIAL_CAPACITY);
    private tiers = new Uint8Array(INITIAL_CAPACITY);
    private scores = new Float64Array(INITIAL_CAPACITY);
    private wasSelected = new Uint8Array(INITIAL_CAPACITY);

    public get count(): number {
        return this._count;
    }

    public lightAt(rank: number): number {
        return this._selected[rank];
    }

    public clear(): void {
        this._count = 0;
        this.wasSelected.fill(NOT_SELECTED);
    }

    public select(lights: SceneLights, maxLights: number, maxCubeLights: number, cameraX: number, cameraY: number, cameraZ: number): void {
        this.reserve(lights.count);
        let candidateCount = 0;
        for (let light = 0; light < lights.count; light++) {
            if (!canCastShadows(lights, light)) continue;
            const directional = lights.kind[light] === LIGHT_KIND_DIRECTIONAL;
            const tier = directional ? DIRECTIONAL_TIER : POSITIONAL_TIER;
            const score = directional ? DIRECTIONAL_SCORE : this.scoreOf(lights, light, cameraX, cameraY, cameraZ);
            this.insertCandidate(candidateCount++, light, tier, score);
        }
        this.wasSelected.fill(NOT_SELECTED);
        let count = 0, cubes = 0;
        for (let rank = 0; rank < candidateCount && count < maxLights; rank++) {
            const light = this.candidates[rank];
            const cube = usesCubeShadow(lights.kind[light]);
            if (cube && cubes >= maxCubeLights) continue;
            if (cube) cubes++;
            this._selected[count++] = light;
            this.wasSelected[light] = SELECTED;
        }
        this._count = count;
    }

    private scoreOf(lights: SceneLights, light: number, cameraX: number, cameraY: number, cameraZ: number): number {
        const p = light * VEC3_FLOATS;
        const distance = Math.hypot(lights.position[p] - cameraX, lights.position[p + 1] - cameraY, lights.position[p + 2] - cameraZ);
        const score = distance / shadowReachOf(lights, light);
        return this.wasSelected[light] === SELECTED ? score - SELECTED_SCORE_BONUS : score;
    }

    private insertCandidate(at: number, light: number, tier: number, score: number): void {
        let slot = at;
        while (slot > 0 && (this.tiers[slot - 1] > tier || (this.tiers[slot - 1] === tier && this.scores[slot - 1] > score))) {
            this.candidates[slot] = this.candidates[slot - 1];
            this.tiers[slot] = this.tiers[slot - 1];
            this.scores[slot] = this.scores[slot - 1];
            slot--;
        }
        this.candidates[slot] = light;
        this.tiers[slot] = tier;
        this.scores[slot] = score;
    }

    private reserve(lightCount: number): void {
        if (lightCount <= this.candidates.length) return;
        let capacity = this.candidates.length;
        while (capacity < lightCount) capacity *= GROWTH_FACTOR;
        this._selected = new Int32Array(capacity);
        this.candidates = new Int32Array(capacity);
        this.tiers = new Uint8Array(capacity);
        this.scores = new Float64Array(capacity);
        const wasSelected = new Uint8Array(capacity);
        wasSelected.set(this.wasSelected);
        this.wasSelected = wasSelected;
    }
}
