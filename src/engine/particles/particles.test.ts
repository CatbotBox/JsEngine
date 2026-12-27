import {createSystems, World} from "../core";
import type {Entity} from "../core";
import {EaseCurve} from "../animation/easeCurve";
import {LoopMode} from "../animation/loopMode";
import {SpriteAnimation, SpriteAnimationClip} from "../animation/spriteAnimation";
import {MAT4_FLOATS} from "../math/mat4Layout";
import {Vec} from "../math/types/vec";
import {Color} from "../rendering/color";
import {SpriteCrowd} from "../rendering/2d/spriteCrowd";
import type {CrowdPainter} from "../rendering/2d/spriteCrowd";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {Mesh} from "../rendering/3d/mesh";
import {MeshBuilder} from "../rendering/3d/meshBuilder";
import {MeshCrowd} from "../rendering/3d/meshCrowd";
import {WorldViewRect, worldViewRectInto} from "../rendering/screenUnits";
import {ActiveScene} from "../scene/sceneInstance";
import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {LocalPosition} from "../translation/localPosition";
import {LocalToWorld} from "../translation/localToWorld";
import {ParticleAim} from "./particleAim";
import {ParticleEffect, ParticleForces, ParticleLayer, ParticleRange, ParticleStart, ParticleTurn} from "./particleEffect";
import {ParticleEmitter} from "./particleEmitter";
import {particlesOf} from "./particles";
import {PARTICLE_MESH_SYSTEMS, ParticleMeshSystem} from "./particleMeshSystem";
import {PARTICLE_SPRITE_SYSTEMS, ParticleSpriteSystem} from "./particleSpriteSystem";
import {emitFrom, PARTICLE_SYSTEMS, ParticleSystem} from "./particleSystem";
import {turnedPicture} from "./turnedPicture";

const FRAME_MS = 100;
const PICTURE = SpriteImage.solid(2, 2, Color.hex("#ffffff"));
const HALF_PICTURE = 1;
const RIGHT = Vec.alloc3(1);
const UP = Vec.alloc3(0, 1);
const VIEW_UNITS = 100;
const DOWN_2D = Vec.alloc3(0, 10);
const STRAIGHT = 0;
const QUARTER_TURN_RAD = Math.PI / 2;
const FADE_OUT = new EaseCurve([{time: 0, value: 1, inTangent: 0, outTangent: -1}, {time: 1, value: 0, inTangent: -1, outTangent: 0}]);

interface Drawn {
    readonly x: number;
    readonly y: number;
    readonly opacity: number;
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, [...PARTICLE_SYSTEMS, ...PARTICLE_SPRITE_SYSTEMS, ...PARTICLE_MESH_SYSTEMS]);
    return world;
}

function effectOf(layer: Partial<ParticleLayer>, effect: Partial<ParticleEffect> = {}): ParticleEffect {
    const layers = [Object.assign(new ParticleLayer(), {image: PICTURE, lifetimeMs: new ParticleRange(1000)}, layer)];
    return Object.assign(new ParticleEffect(), {layers}, effect);
}

function rounded(value: number): number {
    return Math.round(value * 1000) / 1000 + 0;
}

function paintIn(world: World, drawObject: CrowdPainter["drawObject"]): void {
    const view = worldViewRectInto(new WorldViewRect(), 0, 0, VIEW_UNITS, VIEW_UNITS);
    world.tryGetSystem(ParticleSpriteSystem)?.update();
    world.resources.tryGet(SpriteCrowd)?.paintInto({drawObject: (sprite, x, y, depth) => drawObject(sprite, x + view.xMin, y + view.yMin, depth)}, view);
}

function drawnIn(world: World): Drawn[] {
    const drawn: Drawn[] = [];
    paintIn(world, ({opacity}, left, top) => {
        drawn.push({x: rounded(left + HALF_PICTURE), y: rounded(top + HALF_PICTURE), opacity: rounded(opacity)});
    });
    return drawn;
}

function xsIn(world: World): number[] {
    return drawnIn(world).map(({x}) => x);
}

function starting(start: Partial<ParticleStart>): Partial<ParticleLayer> {
    return {start: Object.assign(new ParticleStart(), start)};
}

function flyingRight(speed: number): Partial<ParticleLayer> {
    return starting({spreadRad: STRAIGHT, speedUnitsPerSecond: new ParticleRange(speed)});
}

function spotOf(world: World, x: number): Entity {
    return world.entityManager.createEntity("spot", [Object.assign(new LocalPosition(), {x}), new LocalToWorld()]);
}

describe("particles", () => {
    test("a burst starts where it was called, moves from the next step on and ends with its life", () => {
        const world = newWorld(), effect = effectOf({...flyingRight(10), opacityOverLife: FADE_OUT, lifetimeMs: new ParticleRange(250)});
        particlesOf(world).burst(effect, 5, 3);
        const seen = Array.from({length: 4}, () => {
            world.step(FRAME_MS);
            return drawnIn(world);
        });
        expect(seen).toEqual([[{x: 5, y: 3, opacity: 1}], [{x: 6, y: 3, opacity: 0.6}], [{x: 7, y: 3, opacity: 0.2}], []]);
        expect(world.resources.tryGet(SpriteCrowd)).toBeUndefined();
    });

    test("between two steps a particle is drawn part of the way, and stands still while the simulation is held", () => {
        const world = newWorld();
        particlesOf(world).burst(effectOf(flyingRight(10)), 0, 0);
        world.stepSimulation(FRAME_MS);
        world.stepSimulation(FRAME_MS);
        const halfWay: number[][] = [];
        const drawAt = (tickAlpha: number): void => {
            world.time.interpolatingTicks = true;
            world.time.tickAlpha = tickAlpha;
            halfWay.push(xsIn(world));
        };
        drawAt(0);
        drawAt(0.5);
        world.tryGetSystem(ParticleSystem)!.enabled = false;
        world.stepSimulation(FRAME_MS);
        drawAt(0);
        drawAt(0.5);
        expect(halfWay).toEqual([[0], [0.5], [1], [1]]);
    });

    test("slow motion slows both the flight and the end of a life", () => {
        const world = newWorld(), particles = particlesOf(world);
        particles.burst(effectOf({...flyingRight(10), lifetimeMs: new ParticleRange(120)}), 0, 0);
        particles.timeScale = 0.5;
        const seen = Array.from({length: 4}, () => {
            world.step(FRAME_MS);
            return xsIn(world);
        });
        expect(seen).toEqual([[0], [0.5], [1], []]);
    });

    test("above the limit the oldest particles make room, and one call never gives more than the limit", () => {
        const world = newWorld(), particles = particlesOf(world), effect = effectOf({}, {maxPerLayer: 3});
        for (const x of [1, 2, 3, 4]) particles.burst(effect, x, 0);
        world.step(FRAME_MS);
        particles.burst(effect, 5, 0);
        world.step(FRAME_MS);
        expect(xsIn(world)).toEqual([3, 4, 5]);
        particles.emit(effect, 0, 1_000_000_000, 6, 0, 0, {});
        world.step(FRAME_MS);
        expect(xsIn(world)).toEqual([6, 6, 6]);
    });

    test("a world can hold every layer to fewer particles than its effect allows", () => {
        const world = newWorld(), particles = particlesOf(world), effect = effectOf({burst: 5}, {maxPerLayer: 4});
        particles.burst(effect, 1, 0);
        const alive = [particles.aliveCount()];
        particles.mostPerLayer = 2;
        particles.burst(effect, 2, 0);
        alive.push(particles.aliveCount());
        world.step(FRAME_MS);
        expect([alive, xsIn(world)]).toEqual([[4, 2], [2, 2]]);
    });

    test("a falling particle lands once, lies where it landed and reports its end", () => {
        const world = newWorld(), particles = particlesOf(world);
        const effect = effectOf({forces: Object.assign(new ParticleForces(), {gravityUnitsPerSecondSquared: DOWN_2D, landsBelowUnits: 0.5}), lifetimeMs: new ParticleRange(550), scale: new ParticleRange(2), reports: true});
        particles.burst(effect, 2, 1);
        const landed: string[] = [], ended: string[] = [];
        for (let tick = 0; tick < 8; tick++) {
            world.step(FRAME_MS);
            for (const {x, y, scale} of particles.takeLanded(effect)) landed.push(`${tick}: ${rounded(x)}, ${rounded(y)}, ${scale} times its size`);
            for (const {x, y} of particles.takeEnded(effect)) ended.push(`${tick}: ${rounded(x)}, ${rounded(y)}`);
        }
        expect({landed, ended}).toEqual({landed: ["3: 2, 1.5, 2 times its size"], ended: ["6: 2, 1.5"]});
    });

    test("the same seed gives the same particles", () => {
        const pictureOf = (seed: number): Drawn[] => {
            const world = newWorld();
            particlesOf(world).burst(effectOf({burst: 20, ...starting({speedUnitsPerSecond: new ParticleRange(1, 9)})}, {seed}), 0, 0);
            world.step(FRAME_MS);
            world.step(FRAME_MS);
            return drawnIn(world);
        };
        expect(pictureOf(1)).toEqual(pictureOf(1));
        expect(JSON.stringify(pictureOf(1)) === JSON.stringify(pictureOf(2))).toBe(false);
    });

    test("a ring flies out evenly across its direction, a cone stays within its spread", () => {
        const waysOf = (burst: number, start: Partial<ParticleStart>): number[][] => {
            const world = newWorld(), particles = particlesOf(world), speedUnitsPerSecond = new ParticleRange(10);
            particles.burst(effectOf({burst, ...starting({...start, speedUnitsPerSecond})}), 0, 0);
            const ways: number[][] = [];
            world.step(FRAME_MS);
            world.step(FRAME_MS);
            paintIn(world, (_sprite, left, top, depth) => ways.push([left + HALF_PICTURE, top + HALF_PICTURE, depth].map(rounded)));
            return ways;
        };
        const ring = waysOf(4, {aim: ParticleAim.Ring, direction: UP, evenly: true});
        expect(ring.map(([x, y, z]) => [Math.abs(x) + Math.abs(z), y])).toEqual([[1, 0], [1, 0], [1, 0], [1, 0]]);
        expect(new Set(ring.map(String)).size).toBe(4);
        const cone = waysOf(50, {aim: ParticleAim.Cone, direction: UP, spreadRad: Math.PI / 6});
        expect(cone.every(([x, y, z]) => y >= rounded(Math.cos(Math.PI / 6)) && Math.abs(Math.hypot(x, y, z) - 1) < 0.01)).toBe(true);
        expect(cone.some(([, y]) => y < 0.95)).toBe(true);
    });

    test("an emitter fires its burst once, then its rate for as long as it plays", () => {
        const world = newWorld(), particles = particlesOf(world), emitter = new ParticleEmitter(), spot = spotOf(world, 7);
        emitter.effect = effectOf({burst: 2, perSecond: 15});
        world.entityManager.addComponent(spot, emitter);
        const counts = Array.from({length: 3}, () => {
            world.step(FRAME_MS);
            return particles.aliveCount();
        });
        expect(counts).toEqual([3, 5, 6]);
        world.entityManager.getComponent<ParticleEmitter>(spot, ParticleEmitter)!.playing = false;
        world.step(FRAME_MS);
        expect(particles.aliveCount(emitter.effect)).toBe(6);
        expect(xsIn(world).every(x => x === 7)).toBe(true);
    });

    test("an effect plays, restarts and shows changes to its asset in a world whose game stands still", () => {
        const world = newWorld(), system = world.tryGetSystem(ParticleSystem)!, emitter = new ParticleEmitter(), spot = spotOf(world, 7), tick = world.time.tickCount;
        const effect = emitter.effect = effectOf(flyingRight(10));
        world.entityManager.addComponent(spot, emitter);
        const playing = world.entityManager.getComponent<ParticleEmitter>(spot, ParticleEmitter)!;
        const seen = (): number[] => {
            system.advance(FRAME_MS);
            return xsIn(world);
        };
        expect([seen(), seen()]).toEqual([[0], [1]]);
        effect.layers = [...effect.layers, Object.assign(new ParticleLayer(), {image: PICTURE, burst: 2})];
        particlesOf(world).clear();
        playing.restart();
        expect([seen(), seen(), world.time.tickCount]).toEqual([[0, 0, 0], [1, 0, 0], tick]);
    });

    test("one emitter can play alone, from its own copy, while the system and every other emitter stand still", () => {
        const world = newWorld(), particles = particlesOf(world), effect = effectOf({...flyingRight(10), perSecond: 10, burst: 2});
        const [chosen, other] = [1, 50].map(x => spotOf(world, x)), {entityManager} = world;
        for (const entity of [chosen, other]) entityManager.addComponent(entity, Object.assign(new ParticleEmitter(), {effect}));
        world.tryGetSystem(ParticleSystem)!.enabled = false;
        world.step(FRAME_MS);
        const copy = Object.assign(new ParticleEmitter(), {effect});
        const seen = Array.from({length: 2}, () => {
            emitFrom(particles, copy, chosen, entityManager.getComponent<LocalToWorld>(chosen, LocalToWorld)!.position, FRAME_MS / 1000);
            particles.step(FRAME_MS);
            return xsIn(world);
        });
        expect(seen).toEqual([[1, 1, 1], [2, 2, 2, 1]]);
        expect([chosen, other].map(entity => entityManager.getComponent<ParticleEmitter>(entity, ParticleEmitter)!.started)).toEqual([false, false]);
    });

    test("showing particles again without a step moves nothing", () => {
        const world = newWorld();
        particlesOf(world).burst(effectOf(flyingRight(10)), 0, 0);
        world.step(FRAME_MS);
        world.step(FRAME_MS);
        const shown = [world.tryGetSystem(ParticleSpriteSystem)!, world.tryGetSystem(ParticleMeshSystem)!], before = drawnIn(world);
        expect(shown.map(system => system.derivesOnlyPresentation())).toEqual([true, true]);
        for (const system of [...shown, ...shown]) system.update();
        expect(drawnIn(world)).toEqual(before);
    });

    test("particles that follow an entity move with it and end where it was last", () => {
        const world = newWorld(), spot = spotOf(world, 1), particles = particlesOf(world);
        particles.burst(effectOf(flyingRight(10)), 0, 0, 0, {follow: spot});
        world.step(FRAME_MS);
        world.entityManager.getComponent<LocalPosition>(spot, LocalPosition)!.x = 21;
        world.step(FRAME_MS);
        expect(xsIn(world)).toEqual([22]);
        world.entityManager.destroyEntity(spot);
        world.step(FRAME_MS);
        expect(xsIn(world)).toEqual([23]);
    });

    test("a layer with a mesh is placed among the meshes, turned, sized and colored, and not among the pictures", () => {
        const world = newWorld(), mesh = new Mesh(new MeshBuilder()), turn = Object.assign(new ParticleTurn(), {angleRad: new ParticleRange(QUARTER_TURN_RAD)});
        particlesOf(world).burst(effectOf({mesh, turn, scale: new ParticleRange(2), colors: [Color.hex("#00ff00")]}), 5, 3, 1);
        world.step(FRAME_MS);
        const placed: unknown[] = [];
        world.resources.get(MeshCrowd).visit(new LocalToWorld().matrix, (shown, color, matrices, row) => {
            placed.push([shown === mesh, color, Array.from(matrices.subarray(row * MAT4_FLOATS, (row + 1) * MAT4_FLOATS), rounded)]);
        });
        const columns = [[0, 0, -2, 0], [0, 2, 0, 0], [2, 0, 0, 0], [5, 3, 1, 1]];
        expect(placed).toEqual([[true, Color.hex("#00ff00"), columns.flat()]]);
        expect(drawnIn(world)).toEqual([]);
        world.stop();
        expect(world.resources.tryGet(MeshCrowd)).toBeUndefined();
    });

    test("each particle plays one clip of an animation over its life, turned the way it flies", () => {
        const world = newWorld(), pictures = [[1, 2], [3, 4]].map(widths => widths.map(width => SpriteImage.solid(width, 1, Color.hex("#ffffff"))));
        const frames = new SpriteAnimation(pictures.map((shown, clip) => new SpriteAnimationClip(`${clip}`, shown, [FRAME_MS, FRAME_MS], LoopMode.Once))), turn = Object.assign(new ParticleTurn(), {alongFlight: true});
        particlesOf(world).burst(effectOf({...flyingRight(10), frames, turn, burst: 40, lifetimeMs: new ParticleRange(2 * FRAME_MS)}), 0, 0, 0, {direction: UP});
        for (const frame of [0, 1]) {
            const painted = new Set<SpriteImage | undefined>();
            world.step(FRAME_MS);
            paintIn(world, ({image}) => painted.add(image));
            expect(painted).toEqual(new Set(pictures.map(clip => turnedPicture(clip[frame], QUARTER_TURN_RAD))));
        }
    });

    test("a color given with the burst fills only the layers that name none", () => {
        const world = newWorld(), tints: Color[] = [];
        const effect = effectOf({});
        effect.layers.push(Object.assign(new ParticleLayer(), {image: PICTURE, colors: [Color.hex("#0000ff")]}));
        particlesOf(world).burst(effect, 0, 0, 0, {color: Color.hex("#ff0000"), direction: RIGHT});
        world.step(FRAME_MS);
        paintIn(world, ({tint}) => tints.push(tint));
        expect(tints).toEqual([Color.hex("#ff0000"), Color.hex("#0000ff")]);
    });

    test("another scene, a stopped world and a world that shows none leave nothing behind", () => {
        const world = newWorld(), particles = particlesOf(world), effect = effectOf({burst: 5});
        particles.burst(effect, 0, 0);
        world.step(FRAME_MS);
        world.resources.getOrCreate(ActiveScene).sceneId = 2;
        world.step(FRAME_MS);
        expect(particles.aliveCount()).toBe(0);
        particles.burst(effect, 0, 0);
        expect(particles.aliveCount()).toBe(5);
        world.stop();
        particles.burst(effect, 0, 0);
        expect(particles.aliveCount()).toBe(0);
        expect(world.resources.tryGet(SpriteCrowd)).toBeUndefined();
    });
});
