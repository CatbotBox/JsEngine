import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {System} from "../core/system";
import {World} from "../core/world";
import {Sprite} from "../rendering/2d/sprite";
import {EaseCurve} from "./easeCurve";
import {Ease} from "./easing";
import {TweenEnd} from "./tweenEnd";
import {lerpOpacity} from "./tweenOpacity";
import {SPRITE_TWEEN_PRIORITY, TWEEN_PRIORITY} from "./tweenPriority";
import {lerpPackedRgb} from "./tweenRgb";
import {TweenSpriteOpacity} from "./tweenSpriteOpacity";
import {TweenSpriteOpacityCurve} from "./tweenSpriteOpacityCurve";
import {TWEEN_SPRITE_OPACITY_SYSTEMS, TweenSpriteOpacitySystem} from "./tweenSpriteOpacitySystem";
import {TweenSpriteTint} from "./tweenSpriteTint";
import {TWEEN_SPRITE_TINT_SYSTEMS, TweenSpriteTintSystem} from "./tweenSpriteTintSystem";

const DURATION_MS = 1000;
const HALF_MS = 500;
const QUARTER_MS = 250;
const BLACK = 0x000000;
const WHITE = 0xffffff;
const MID_GREY = 0x808080;
const MAGENTA = 0xff00ff;
const GAME_TINT = 0x123456;
const SWEEP_STEPS = 97;
const SWEEP_COLOURS = [0x000000, 0xffffff, 0xffb7ce, 0x123456, 0xfe01a7, 0x7f8081, 0x00ff00];
const OVERSHOOT_T = 1.5;
const UNDERSHOOT_T = -0.5;
const GAME_LOGIC_PRIORITY = 0;
const OVERSHOOT_STEPS = 4;
const MID_GREY_TO_MAGENTA_AT_UNDERSHOOT = 0x41c041;
const QUARTER = 0.25;
const BLINK_CURVE = new EaseCurve([{time: 0, value: 0, inTangent: 0, outTangent: 0}, {time: 0.5, value: 1, inTangent: 0, outTangent: 0}, {time: 1, value: 0, inTangent: 0, outTangent: 0}]);
const SMOOTHSTEP_AT_HALF_SEGMENT = 0.5;
const BLINK_STEPS = 4;

const REFERENCE_RED_SHIFT = 16;
const REFERENCE_GREEN_SHIFT = 8;
const REFERENCE_BLUE_SHIFT = 0;
const REFERENCE_CHANNEL_MASK = 0xff;

function referenceChannel(from: number, to: number, shift: number, progress: number): number {
    const start = (from >> shift) & REFERENCE_CHANNEL_MASK;
    return Math.round(start + (((to >> shift) & REFERENCE_CHANNEL_MASK) - start) * progress);
}

function referenceInterpolateRgb(from: number, to: number, progress: number): number {
    if (progress >= 1) return to;
    if (progress <= 0) return from;
    return (referenceChannel(from, to, REFERENCE_RED_SHIFT, progress) << REFERENCE_RED_SHIFT)
        | (referenceChannel(from, to, REFERENCE_GREEN_SHIFT, progress) << REFERENCE_GREEN_SHIFT)
        | referenceChannel(from, to, REFERENCE_BLUE_SHIFT, progress);
}

class GameTintSystem extends System {
    private readonly sprites = this.createEntityQuery([Sprite]);

    override priority(): number {
        return GAME_LOGIC_PRIORITY;
    }

    onUpdate(): void {
        this.sprites.stream({write: {sprite: Sprite}}).consume(({sprite}) => {
            sprite.tint = GAME_TINT;
        });
    }
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(EntityCommandBufferSystem);
    createSystems(world, TWEEN_SPRITE_TINT_SYSTEMS);
    createSystems(world, TWEEN_SPRITE_OPACITY_SYSTEMS);
    return world;
}

function spriteEntity(world: World, tint: number): Entity {
    return world.entityManager.createEntity("sprite", [new Sprite(undefined, tint)]);
}

function spriteOf(world: World, entity: Entity): Sprite {
    return world.entityManager.getComponent<Sprite>(entity, Sprite)!;
}

describe("sprite tween maths", () => {
    test("lerpPackedRgb matches the 2D demo's old interpolateRgb bit for bit inside 0-1", () => {
        for (const from of SWEEP_COLOURS) {
            for (const to of SWEEP_COLOURS) {
                for (let step = 0; step <= SWEEP_STEPS; step++) {
                    const t = step / SWEEP_STEPS;
                    expect(lerpPackedRgb(from, to, t)).toBe(referenceInterpolateRgb(from, to, t));
                }
            }
        }
    });

    test("lerpPackedRgb carries overshoot past the ends and clamps each channel", () => {
        expect(lerpPackedRgb(MID_GREY, MAGENTA, OVERSHOOT_T)).toBe(MAGENTA);
        expect(lerpPackedRgb(MID_GREY, MAGENTA, UNDERSHOOT_T)).toBe(MID_GREY_TO_MAGENTA_AT_UNDERSHOOT);
    });

    test("lerpOpacity clamps to 0-1", () => {
        expect(lerpOpacity(0, 1, OVERSHOOT_T)).toBe(1);
        expect(lerpOpacity(1, 0, OVERSHOOT_T)).toBe(0);
        expect(lerpOpacity(0, 1, QUARTER)).toBe(QUARTER);
    });
});

describe("sprite tween systems", () => {
    test("TweenSpriteTint fades from the current tint and is removed on the exact target", () => {
        const world = newWorld(), entity = spriteEntity(world, BLACK);
        TweenSpriteTint.start(world.entityManager, entity, WHITE, DURATION_MS);
        world.step(HALF_MS);
        expect(spriteOf(world, entity).tint).toBe(MID_GREY);
        world.step(HALF_MS);
        expect(spriteOf(world, entity).tint).toBe(WHITE);
        expect(world.entityManager.getComponent<TweenSpriteTint>(entity, TweenSpriteTint)).toBeUndefined();
    });

    test("TweenSpriteOpacity stays within 0-1 under an overshooting ease and ends on its target", () => {
        const world = newWorld(), entity = spriteEntity(world, WHITE);
        TweenSpriteOpacity.start(world.entityManager, entity, 0, DURATION_MS, {ease: Ease.BackIn});
        for (let step = 0; step < OVERSHOOT_STEPS; step++) {
            world.step(QUARTER_MS);
            const opacity = spriteOf(world, entity).opacity;
            expect(opacity >= 0 && opacity <= 1).toBe(true);
        }
        expect(spriteOf(world, entity).opacity).toBe(0);
        expect(world.entityManager.getComponent<TweenSpriteOpacity>(entity, TweenSpriteOpacity)).toBeUndefined();
    });

    test("Keep leaves a finished tint tween that no longer writes the sprite", () => {
        const world = newWorld(), entity = spriteEntity(world, BLACK);
        TweenSpriteTint.start(world.entityManager, entity, WHITE, DURATION_MS, {onComplete: TweenEnd.Keep});
        world.step(DURATION_MS);
        expect(world.entityManager.getComponent<TweenSpriteTint>(entity, TweenSpriteTint)!.finished).toBe(true);
        spriteOf(world, entity).tint = GAME_TINT;
        world.step(HALF_MS);
        expect(spriteOf(world, entity).tint).toBe(GAME_TINT);
    });

    test("DestroyEntity destroys the sprite after the completing step", () => {
        const world = newWorld(), entity = spriteEntity(world, WHITE);
        TweenSpriteOpacity.start(world.entityManager, entity, 0, DURATION_MS, {onComplete: TweenEnd.DestroyEntity});
        world.step(HALF_MS);
        expect(world.entityManager.exists(entity)).toBe(true);
        world.step(HALF_MS);
        expect(world.entityManager.exists(entity)).toBe(false);
    });

    test("a sprite tween on an entity without a Sprite does nothing", () => {
        const world = newWorld();
        const tint = new TweenSpriteTint();
        const entity = world.entityManager.createEntity("no sprite", [tint]);
        world.step(HALF_MS);
        expect(world.entityManager.hasComponent(entity, Sprite)).toBe(false);
        expect(world.entityManager.getComponent<TweenSpriteTint>(entity, TweenSpriteTint)!.elapsedMs).toBe(0);
    });

    test("sprite tweens run after game logic, so a running tween owns the sprite's value", () => {
        expect(SPRITE_TWEEN_PRIORITY).toBeGreaterThan(GAME_LOGIC_PRIORITY);
        expect(SPRITE_TWEEN_PRIORITY).toBeGreaterThan(TWEEN_PRIORITY);
        const world = newWorld();
        createSystems(world, [GameTintSystem]);
        expect(world.getOrCreateSystem(TweenSpriteTintSystem).priority()).toBe(SPRITE_TWEEN_PRIORITY);
        expect(world.getOrCreateSystem(TweenSpriteOpacitySystem).priority()).toBe(SPRITE_TWEEN_PRIORITY);
        const entity = spriteEntity(world, BLACK);
        TweenSpriteTint.start(world.entityManager, entity, WHITE, DURATION_MS, {from: BLACK});
        world.step(HALF_MS);
        expect(spriteOf(world, entity).tint).toBe(MID_GREY);
        world.step(HALF_MS);
        world.step(HALF_MS);
        expect(spriteOf(world, entity).tint).toBe(GAME_TINT);
    });

    test("a TweenSpriteOpacity with a curve blinks out and back, then both components go", () => {
        const world = newWorld(), entity = spriteEntity(world, WHITE);
        TweenSpriteOpacity.start(world.entityManager, entity, 0, DURATION_MS, {curve: BLINK_CURVE});
        const opacities: number[] = [];
        for (let step = 0; step < BLINK_STEPS; step++) {
            world.step(QUARTER_MS);
            opacities.push(spriteOf(world, entity).opacity);
        }
        expect(opacities).toEqual([1 - SMOOTHSTEP_AT_HALF_SEGMENT, 0, 1 - SMOOTHSTEP_AT_HALF_SEGMENT, 1]);
        expect(world.entityManager.getComponent<TweenSpriteOpacity>(entity, TweenSpriteOpacity)).toBeUndefined();
        expect(world.entityManager.getComponent<TweenSpriteOpacityCurve>(entity, TweenSpriteOpacityCurve)).toBeUndefined();
    });
});
