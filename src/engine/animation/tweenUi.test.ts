import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {GcSystem} from "../core/gcSystem";
import {World} from "../core/world";
import {Vec, Vec2} from "../math/types/vec";
import {Camera} from "../rendering/camera";
import {ScreenSize} from "../rendering/screenSize";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {UI_DRAW_FLOATS, UI_DRAW_IMAGE, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../ui/node/uiDrawList";
import {UiDrawListSystem} from "../ui/node/uiDrawListSystem";
import {UiImage} from "../ui/node/uiImage";
import {UiOffset} from "../ui/node/uiOffset";
import {EaseCurve} from "./easeCurve";
import {Ease} from "./easing";
import {TweenUiImageOpacity} from "./tweenUiImageOpacity";
import {TWEEN_UI_IMAGE_OPACITY_SYSTEMS, TweenUiImageOpacitySystem} from "./tweenUiImageOpacitySystem";
import {TweenUiImageTint} from "./tweenUiImageTint";
import {TweenUiImageTintCurve} from "./tweenUiImageTintCurve";
import {TWEEN_UI_IMAGE_TINT_SYSTEMS, TweenUiImageTintSystem} from "./tweenUiImageTintSystem";
import {TweenUiOffset} from "./tweenUiOffset";
import {TweenUiOffsetCurve} from "./tweenUiOffsetCurve";
import {TWEEN_UI_OFFSET_SYSTEMS, TweenUiOffsetSystem} from "./tweenUiOffsetSystem";

const DURATION_MS = 1000;
const HALF_MS = 500;
const QUARTER_MS = 250;
const DELAY_MS = 500;
const TARGET_X = 10;
const TARGET_Y = -4;
const MOVED_X = 2;
const MOVED_Y = 6;
const BLACK = 0x000000;
const WHITE = 0xffffff;
const MID_GREY = 0x808080;
const OVERSHOOT_STEPS = 4;
const HOP_CURVE = new EaseCurve([{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 0.5, value: 1, inTangent: 0, outTangent: 0}, {time: 1, value: 0, inTangent: -2, outTangent: 0}]);
const HOP_STEPS = 4;
const FIRST_HOP_PROGRESS = 0.25;
const F32_DIGITS = 5;
const SCREEN_WIDTH = 40;
const SCREEN_HEIGHT = 12;
const CROSS_RGB = 0xffffff;
const START_X = 4;
const START_Y = 2;
const END_X = 20;
const END_Y = 8;
const HALF_OPAQUE = 0.5;
const TRANSPARENT = 0;
const START_TINT = 0x000000;
const END_TINT = 0xff00ff;
const HALF_TINT = 0x800080;

interface DrawnImage {
    readonly x: number;
    readonly y: number;
    readonly tint: number;
    readonly opacity: number;
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(EntityCommandBufferSystem);
    createSystems(world, TWEEN_UI_OFFSET_SYSTEMS);
    createSystems(world, TWEEN_UI_IMAGE_OPACITY_SYSTEMS);
    createSystems(world, TWEEN_UI_IMAGE_TINT_SYSTEMS);
    return world;
}

function crossImage(): SpriteImage {
    return SpriteImage.fromPattern([" # ", "###", " # "], {"#": CROSS_RGB});
}

function imageNode(world: World, name: string, tint: number = WHITE): Entity {
    const image = new UiImage();
    image.image = crossImage();
    image.tint = tint;
    return world.entityManager.createEntity(name, [image, new UiOffset()]);
}

function offsetOf(world: World, entity: Entity): number[] {
    const offset = world.entityManager.getComponent<UiOffset>(entity, UiOffset)!;
    return [offset.x, offset.y];
}

function imageOf(world: World, entity: Entity): UiImage {
    return world.entityManager.getComponent<UiImage>(entity, UiImage)!;
}

function drawnImages(list: UiDrawList): DrawnImage[] {
    const drawn: DrawnImage[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_IMAGE) continue;
        const base = command * UI_DRAW_FLOATS;
        drawn.push({x: list.geometry[base + UI_DRAW_X], y: list.geometry[base + UI_DRAW_Y], tint: list.tints[command], opacity: list.opacities[command]});
    }
    return drawn;
}

describe("UI tween systems", () => {
    test("UI tweens run in the root group after the simulation starts", () => {
        const world = newWorld();
        const root = world.rootSystemGroup!.systems;
        const simulationStart = root.indexOf(world.getOrCreateSystem(GcSystem));
        expect([
            world.getOrCreateSystem(TweenUiOffsetSystem),
            world.getOrCreateSystem(TweenUiImageOpacitySystem),
            world.getOrCreateSystem(TweenUiImageTintSystem),
        ].every(system => root.indexOf(system) > simulationStart)).toBe(true);
    });

    test("TweenUiOffset moves halfway at half time, lands exactly on its target and is removed", () => {
        const world = newWorld(), entity = imageNode(world, "mover");
        TweenUiOffset.start(world.entityManager, entity, Vec2.alloc(TARGET_X, TARGET_Y), DURATION_MS);
        world.step(HALF_MS);
        expect(offsetOf(world, entity)).toEqual([TARGET_X / 2, TARGET_Y / 2]);
        world.step(HALF_MS);
        expect(offsetOf(world, entity)).toEqual([TARGET_X, TARGET_Y]);
        expect(world.entityManager.getComponent<TweenUiOffset>(entity, TweenUiOffset)).toBeUndefined();
    });

    test("TweenUiOffset adds the UiOffset it requires", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("bare");
        TweenUiOffset.start(world.entityManager, entity, Vec2.alloc(TARGET_X, 0), DURATION_MS);
        expect(world.entityManager.hasComponent(entity, UiOffset)).toBe(true);
    });

    test("fromCurrent captures the offset at the end of the delay", () => {
        const world = newWorld(), entity = imageNode(world, "mover");
        TweenUiOffset.start(world.entityManager, entity, Vec2.alloc(TARGET_X, 0), DURATION_MS, {delayMs: DELAY_MS});
        world.step(QUARTER_MS);
        const offset = world.entityManager.getComponent<UiOffset>(entity, UiOffset)!;
        offset.x = MOVED_X;
        offset.y = MOVED_Y;
        world.step(QUARTER_MS);
        expect(offsetOf(world, entity)).toEqual([MOVED_X, MOVED_Y]);
        const tween = world.entityManager.getComponent<TweenUiOffset>(entity, TweenUiOffset)!;
        expect([Vec.toArray(tween.from), tween.fromCurrent]).toEqual([[MOVED_X, MOVED_Y], false]);
        world.step(HALF_MS);
        expect(offsetOf(world, entity)).toEqual([(MOVED_X + TARGET_X) / 2, MOVED_Y / 2]);
    });

    test("TweenUiImageOpacity stays within 0-1 under an overshooting ease and ends on its target", () => {
        const world = newWorld(), entity = imageNode(world, "fader");
        TweenUiImageOpacity.start(world.entityManager, entity, TRANSPARENT, DURATION_MS, {ease: Ease.BackIn});
        for (let step = 0; step < OVERSHOOT_STEPS; step++) {
            world.step(QUARTER_MS);
            const opacity = imageOf(world, entity).opacity;
            expect(opacity >= 0 && opacity <= 1).toBe(true);
        }
        expect(imageOf(world, entity).opacity).toBe(TRANSPARENT);
        expect(world.entityManager.getComponent<TweenUiImageOpacity>(entity, TweenUiImageOpacity)).toBeUndefined();
    });

    test("TweenUiImageTint fades from the current tint and reaches its target", () => {
        const world = newWorld(), entity = imageNode(world, "tinter", BLACK);
        TweenUiImageTint.start(world.entityManager, entity, WHITE, DURATION_MS);
        world.step(HALF_MS);
        expect(imageOf(world, entity).tint).toBe(MID_GREY);
        world.step(HALF_MS);
        expect(imageOf(world, entity).tint).toBe(WHITE);
        expect(world.entityManager.getComponent<TweenUiImageTint>(entity, TweenUiImageTint)).toBeUndefined();
    });

    test("a TweenUiOffset with a curve follows the curve out and back, then both components go", () => {
        const world = newWorld(), entity = imageNode(world, "hopper");
        TweenUiOffset.start(world.entityManager, entity, Vec2.alloc(TARGET_X, 0), DURATION_MS, {curve: HOP_CURVE});
        const xs: number[] = [];
        for (let step = 0; step < HOP_STEPS; step++) {
            world.step(QUARTER_MS);
            xs.push(offsetOf(world, entity)[0]);
        }
        expect([xs[1], xs[3]]).toEqual([TARGET_X, 0]);
        expect(xs[0]).toBeCloseTo(HOP_CURVE.evaluate(FIRST_HOP_PROGRESS) * TARGET_X, F32_DIGITS);
        expect(world.entityManager.getComponent<TweenUiOffset>(entity, TweenUiOffset)).toBeUndefined();
        expect(world.entityManager.getComponent<TweenUiOffsetCurve>(entity, TweenUiOffsetCurve)).toBeUndefined();
    });

    test("a UI tween with Ease.Curve and no companion throws naming the entity, the tween and the companion it needs", () => {
        const world = newWorld(), entity = imageNode(world, "blinker");
        const tween = new TweenUiImageTint();
        tween.ease = Ease.Curve;
        world.entityManager.addComponent(entity, tween);
        const expected = `"blinker" (entity ${entity}) has a TweenUiImageTint with ease Curve but no TweenUiImageTintCurve holding a curve`;
        expect(() => world.step(QUARTER_MS)).toThrow(expected);
        world.entityManager.addComponent(entity, new TweenUiImageTintCurve());
        expect(() => world.step(QUARTER_MS)).toThrow(expected);
    });
});

describe("UI tweens in the draw list", () => {
    test("an image root's draw command carries the tweened position, opacity and tint at half time and at the end", () => {
        const world = newWorld();
        world.getOrCreateSystem(UiDrawListSystem);
        const camera = world.entityManager.createEntity("camera", [new Camera()]);
        const screenSize = world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const entity = imageNode(world, "badge", START_TINT);
        TweenUiOffset.start(world.entityManager, entity, Vec2.alloc(END_X, END_Y), DURATION_MS, {from: Vec2.alloc(START_X, START_Y)});
        TweenUiImageOpacity.start(world.entityManager, entity, TRANSPARENT, DURATION_MS);
        TweenUiImageTint.start(world.entityManager, entity, END_TINT, DURATION_MS);
        world.step(HALF_MS);
        const list = world.resources.get(UiDrawList);
        expect(drawnImages(list)).toEqual([{x: (START_X + END_X) / 2, y: (START_Y + END_Y) / 2, tint: HALF_TINT, opacity: HALF_OPAQUE}]);
        world.step(HALF_MS);
        expect(drawnImages(list)).toEqual([{x: END_X, y: END_Y, tint: END_TINT, opacity: TRANSPARENT}]);
    });
});
