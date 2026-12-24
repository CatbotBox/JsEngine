import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import {PARTICLE_MESH_SYSTEMS, PARTICLE_SPRITE_SYSTEMS, PARTICLE_SYSTEMS, ParticleEffect, ParticleForces, ParticleLayer, ParticleRange, ParticleStart, particlesOf} from "@jsengine/engine/particles";
import {Camera} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {FieldOfView} from "@jsengine/engine/rendering/3d";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {ParticlePreviewSystem} from "./particlePreviewSystem";
import {PreviewedEffect} from "./previewedEffect";

const TICK_MS = 1000 / 60;
const BURST = 3;
const LIFETIME_MS = 200;
const TICKS_OF_A_LIFE = 12;
const TICKS_UNTIL_REPEAT = 30;
const PICTURE = SpriteImage.solid(1, 1, 0xFFFFFF);

interface Preview {
    readonly world: World;
    readonly previewed: PreviewedEffect;
    readonly camera: Entity;
}

function burstEffect(layer: Partial<ParticleLayer> = {}): ParticleEffect {
    const start = Object.assign(new ParticleStart(), {spreadRad: 0, speedUnitsPerSecond: new ParticleRange(60)});
    const layers = [Object.assign(new ParticleLayer(), {image: PICTURE, burst: BURST, lifetimeMs: new ParticleRange(LIFETIME_MS), start}, layer)];
    return Object.assign(new ParticleEffect(), {layers});
}

function previewOf(effect: ParticleEffect): Preview {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, [...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS, ParticlePreviewSystem]);
    const camera = world.entityManager.createEntity("camera", [new Camera(), new LocalPosition(), new LocalRotation()]);
    const previewed = Object.assign(world.resources.getOrCreate(PreviewedEffect), {effect});
    return {world, previewed, camera};
}

function tick({world}: Preview, count: number): void {
    for (let index = 0; index < count; index++) world.step(TICK_MS);
}

function shownXs({world}: Preview): number[] {
    const xs: number[] = [];
    const drawn = {x: 0, y: 0, z: 0, life: 0, scale: 0, angle: 0, color: 0, opacity: 0, clip: 0};
    particlesOf(world).visitCrowds((crowd, layer) => {
        for (let index = 0; index < crowd.count; index++) if (crowd.drawnInto(drawn, layer, index, 0, TICK_MS / 1000)) xs.push(Math.round(drawn.x));
    });
    return xs;
}

describe("the preview of a particle effect", () => {
    test("plays the effect as soon as it is opened and starts it again after it has ended", () => {
        const preview = previewOf(burstEffect()), alive: number[] = [];
        for (const ticks of [1, TICKS_OF_A_LIFE + 1, TICKS_UNTIL_REPEAT]) {
            tick(preview, ticks);
            alive.push(preview.previewed.aliveCount);
        }
        expect(alive).toEqual([BURST, 0, BURST]);
    });

    test("pausing holds the particles, one step moves them on by one tick, and restarting begins again", () => {
        const preview = previewOf(burstEffect({lifetimeMs: new ParticleRange(10_000)})), {previewed} = preview;
        tick(preview, 5);
        previewed.paused = true;
        const seen: number[][] = [];
        const see = (): void => {
            tick(preview, 3);
            seen.push(shownXs(preview));
        };
        see();
        previewed.steps++;
        see();
        previewed.steps += 2;
        see();
        previewed.restarts++;
        see();
        previewed.steps++;
        see();
        expect(seen).toEqual([[4, 4, 4], [5, 5, 5], [7, 7, 7], [], [0, 0, 0]]);
    });

    test("a changed value shows at once and at the same moment of the effect, playing or paused", () => {
        const effect = burstEffect({lifetimeMs: new ParticleRange(10_000)}), preview = previewOf(effect), {previewed} = preview;
        tick(preview, 5);
        previewed.paused = true;
        effect.layers[0].burst = 1;
        effect.layers[0].start!.speedUnitsPerSecond = new ParticleRange(120);
        previewed.changes++;
        tick(preview, 1);
        expect(shownXs(preview)).toEqual([8]);
        previewed.paused = false;
        effect.layers[0].burst = 2;
        previewed.changes++;
        tick(preview, 1);
        expect(shownXs(preview)).toEqual([10, 10]);
    });

    test("the camera looks at the whole flight of the particles, flat for pictures and in depth for shapes in space", () => {
        const flat = previewOf(burstEffect()), xOf = ({world, camera}: Preview): number => world.entityManager.getComponent<LocalPosition>(camera, LocalPosition)!.x;
        tick(flat, 1);
        expect(xOf(flat)).toBeGreaterThan(3);
        expect(flat.world.entityManager.getComponent<FieldOfView>(flat.camera, FieldOfView)).toBeUndefined();

        const inSpace = previewOf(burstEffect({facesCamera: true}));
        tick(inSpace, 1);
        const position = inSpace.world.entityManager.getComponent<LocalPosition>(inSpace.camera, LocalPosition)!;
        expect(position.z).toBeLessThan(-5);
        expect(position.y).toBeGreaterThan(0);
        expect(inSpace.world.entityManager.getComponent<FieldOfView>(inSpace.camera, FieldOfView)).toBeDefined();
    });

    test("the camera follows a change only after it has settled", () => {
        const effect = burstEffect(), preview = previewOf(effect), {previewed, world, camera} = preview;
        const y = (): number => Math.sign(world.entityManager.getComponent<LocalPosition>(camera, LocalPosition)!.y);
        tick(preview, 1);
        effect.layers[0].forces = Object.assign(new ParticleForces(), {gravityUnitsPerSecondSquared: Vec.alloc3(0, 500)});
        previewed.changes++;
        tick(preview, 2);
        const early = y();
        tick(preview, 30);
        expect([early, y()]).toEqual([0, 1]);
    });
});
