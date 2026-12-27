import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Vec} from "@jsengine/engine/math";
import {PARTICLE_MESH_SYSTEMS, PARTICLE_SPRITE_SYSTEMS, PARTICLE_SYSTEMS, ParticleEffect, ParticleForces, ParticleLayer, ParticleRange, ParticleStart, particlesOf} from "@jsengine/engine/particles";
import {Camera, Color, ScreenSize} from "@jsengine/engine/rendering";
import {SpriteImage} from "@jsengine/engine/rendering/2d";
import {FieldOfView} from "@jsengine/engine/rendering/3d";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {LocalPosition, LocalRotation} from "@jsengine/engine/translation";
import {MOST_PREVIEWED_PER_LAYER} from "../../../../model/previewLimits";
import {ParticlePreviewSystem} from "./particlePreviewSystem";
import {PreviewedEffect} from "./previewedEffect";

const TICK_MS = 1000 / 60;
const BURST = 3;
const LIFETIME_MS = 200;
const TICKS_OF_A_LIFE = 12;
const TICKS_UNTIL_REPEAT = 30;
const HUGE = 1_000_000_000;
const PICTURE = SpriteImage.solid(1, 1, Color.hex("#ffffff"));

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

function previewWorld(effect: ParticleEffect): Omit<Preview, "camera"> {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, [...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS, ParticlePreviewSystem]);
    return {world, previewed: Object.assign(world.resources.getOrCreate(PreviewedEffect), {effect})};
}

function cameraIn({world}: Omit<Preview, "camera">, screen: ScreenSize = new ScreenSize()): Entity {
    return world.entityManager.createEntity("camera", [new Camera(), screen, new LocalPosition(), new LocalRotation()]);
}

function previewOf(effect: ParticleEffect): Preview {
    const preview = previewWorld(effect);
    return {...preview, camera: cameraIn(preview)};
}

function positionOf({world}: Omit<Preview, "camera">, camera: Entity): LocalPosition {
    return world.entityManager.getComponent<LocalPosition>(camera, LocalPosition)!;
}

function tick({world}: Omit<Preview, "camera">, count: number): void {
    for (let index = 0; index < count; index++) world.step(TICK_MS);
}

function shownXs({world}: Preview): number[] {
    const xs: number[] = [];
    const drawn = {x: 0, y: 0, z: 0, life: 0, scale: 0, angle: 0, color: Color.BLACK, opacity: 0, clip: 0};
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

    test("a step after the end begins the effect again", () => {
        const preview = previewOf(burstEffect()), {previewed} = preview, alive: number[] = [];
        tick(preview, TICKS_OF_A_LIFE + 2);
        previewed.paused = true;
        for (const steps of [0, 1]) {
            previewed.steps += steps;
            tick(preview, 1);
            alive.push(previewed.aliveCount);
        }
        expect(alive).toEqual([0, BURST]);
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

    test("the camera is aimed as soon as there is one, and again when the view gets another shape", () => {
        const preview = previewWorld(burstEffect({facesCamera: true}));
        tick(preview, 2);
        const screen = Object.assign(new ScreenSize(), {x: 80, y: 40}), camera = cameraIn(preview, screen), distance = (): number => Math.abs(positionOf(preview, camera).z);
        tick(preview, 1);
        const square = distance();
        screen.x = 240;
        tick(preview, 1);
        expect([square > 0, distance() < square]).toEqual([true, true]);
    });

    test("numbers far too large show as many particles as the preview allows and say so", () => {
        const effect = burstEffect({perSecond: HUGE, burst: HUGE}), preview = previewOf(effect), {previewed} = preview;
        effect.maxPerLayer = MOST_PREVIEWED_PER_LAYER;
        tick(preview, 1);
        const allowed = [previewed.aliveCount, previewed.holdsBack];
        effect.maxPerLayer = HUGE;
        previewed.changes++;
        tick(preview, 1);
        expect([allowed, [previewed.aliveCount, previewed.holdsBack]]).toEqual([[MOST_PREVIEWED_PER_LAYER, false], [MOST_PREVIEWED_PER_LAYER, true]]);
    });

    test("a change goes back to the same moment, or as near to it as a crowded effect can get at once", () => {
        const momentAfterChange = (burst: number): number => {
            const preview = previewOf(burstEffect({burst, lifetimeMs: new ParticleRange(10_000)}));
            preview.previewed.effect!.maxPerLayer = HUGE;
            tick(preview, 300);
            preview.previewed.changes++;
            tick(preview, 1);
            return shownXs(preview)[0];
        };
        expect([momentAfterChange(BURST), momentAfterChange(HUGE)]).toEqual([300, 50]);
    });
});
