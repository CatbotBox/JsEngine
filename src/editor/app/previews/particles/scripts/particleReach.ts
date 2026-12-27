import {NULL_ENTITY} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {Vec3} from "@jsengine/engine/math";
import {emitFrom, ParticleEmitter, Particles} from "@jsengine/engine/particles";
import type {ParticleEffect, ParticleLayer} from "@jsengine/engine/particles";
import {Color} from "@jsengine/engine/rendering";
import type {SpriteImage} from "@jsengine/engine/rendering/2d";
import type {Vector3} from "../../../../model/editorCameraMath";
import {flows} from "../../../../model/emitterPlayback";
import {MOST_PREVIEWED_PER_LAYER} from "../../../../model/previewLimits";

export interface ParticleReach {
    readonly min: Vector3;
    readonly max: Vector3;
}

const MEASURED_STEP_MS = 50;
const LONGEST_MEASURED_MS = 10_000;
const MS_PER_SECOND = 1000;
const LIFETIMES_OF_A_FLOW = 2;
const ONE_LIFETIME = 1;
const AT_LAST_STEP = 0;
const HALF = 0.5;
const NO_SIZE = 0;
const LEAST_VISIBLE_SHARE = 0.2;
const EMITTER_SPOT = Vec3.alloc();

function measuredMs(effect: ParticleEffect): number {
    const longest = Math.max(0, ...effect.layers.map(({lifetimeMs}) => Math.max(lifetimeMs.min, lifetimeMs.max)));
    return Math.min(LONGEST_MEASURED_MS, longest * (flows(effect) ? LIFETIMES_OF_A_FLOW : ONE_LIFETIME));
}

function halfDiagonalOf(image: SpriteImage | undefined): number {
    return image === undefined ? NO_SIZE : Math.hypot(image.widthUnits, image.heightUnits) * HALF;
}

function halfSizeOf({mesh, image, frames}: ParticleLayer): number {
    if (mesh !== undefined) return Math.max(...[...mesh.bounds].map(Math.abs));
    return Math.max(halfDiagonalOf(image), ...(frames?.clips ?? []).flatMap(clip => clip.frames.map(halfDiagonalOf)));
}

export function particleReachOf(world: World, effect: ParticleEffect): ParticleReach {
    const particles = new Particles(world), emitter = Object.assign(new ParticleEmitter(), {effect});
    const min: [number, number, number] = [0, 0, 0], max: [number, number, number] = [0, 0, 0];
    const drawn = {x: 0, y: 0, z: 0, life: 0, scale: 0, angle: 0, color: Color.BLACK, opacity: 0, clip: 0};
    const include = (axis: number, at: number, halfSize: number): void => {
        min[axis] = Math.min(min[axis], at - halfSize);
        max[axis] = Math.max(max[axis], at + halfSize);
    };
    const halfSizes = new Map(effect.layers.map(layer => [layer, halfSizeOf(layer)]));
    const largestScales = new Map<ParticleLayer, number>();
    const isVisible = (layer: ParticleLayer): boolean => {
        const largest = Math.max(largestScales.get(layer) ?? NO_SIZE, drawn.scale);
        largestScales.set(layer, largest);
        return drawn.opacity >= LEAST_VISIBLE_SHARE * layer.opacity && drawn.scale >= LEAST_VISIBLE_SHARE * largest;
    };
    const totalMs = measuredMs(effect);
    particles.simulated = true;
    particles.mostPerLayer = MOST_PREVIEWED_PER_LAYER;
    for (let playedMs = 0; playedMs <= totalMs; playedMs += MEASURED_STEP_MS) {
        emitFrom(particles, emitter, NULL_ENTITY, EMITTER_SPOT, MEASURED_STEP_MS / MS_PER_SECOND);
        particles.step(MEASURED_STEP_MS);
        particles.visitCrowds((crowd, layer, _origin, _stepsBack, stepSeconds) => {
            const halfSize = halfSizes.get(layer) ?? NO_SIZE;
            for (let index = 0; index < crowd.count; index++) {
                if (!crowd.drawnInto(drawn, layer, index, AT_LAST_STEP, stepSeconds) || !isVisible(layer)) continue;
                const size = halfSize * drawn.scale;
                include(0, drawn.x, size);
                include(1, drawn.y, size);
                include(2, drawn.z, size);
            }
        });
    }
    return {min, max};
}
