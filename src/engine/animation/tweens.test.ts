import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import {Component} from "../core/component";
import type {ComponentCtor} from "../core/component";
import {createSystems} from "../core/createSystems";
import type {Entity} from "../core/entity";
import {commandBufferOf, EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {World} from "../core/world";
import {Quaternions} from "../math/quaternions";
import {Vec, Vec2, Vec3} from "../math/types/vec";
import {Color} from "../rendering/color";
import {Camera} from "../rendering/camera";
import {ScreenSize} from "../rendering/screenSize";
import {Sprite} from "../rendering/2d/sprite";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {LocalPosition} from "../translation/localPosition";
import {LocalRotation} from "../translation/localRotation";
import {LocalScale} from "../translation/localScale";
import {UI_DRAW_FLOATS, UI_DRAW_IMAGE, UI_DRAW_X, UI_DRAW_Y, UiDrawList} from "../ui/node/uiDrawList";
import {UiDrawListSystem} from "../ui/node/uiDrawListSystem";
import {UiImage} from "../ui/node/uiImage";
import {UiOffset} from "../ui/node/uiOffset";
import {EaseCurve} from "./easeCurve";
import {Ease} from "./easing";
import {LoopMode} from "./loopMode";
import type {TweenComponent, TweenOptions} from "./tweenComponent";
import type {TweenCurveComponent} from "./tweenCurveComponent";
import {TweenEnd} from "./tweenEnd";
import {lerpOpacity} from "./tweenOpacity";
import {TweenPosition, TweenPositionCurve} from "./tweenPosition";
import {TWEEN_POSITION_SYSTEMS} from "./tweenPositionSystem";
import {lerpPackedRgb} from "./tweenRgb";
import {TweenRotation, TweenRotationCurve} from "./tweenRotation";
import {TWEEN_ROTATION_SYSTEMS} from "./tweenRotationSystem";
import {TweenScale, TweenScaleCurve} from "./tweenScale";
import {TWEEN_SCALE_SYSTEMS} from "./tweenScaleSystem";
import {TweenSpriteOpacity, TweenSpriteOpacityCurve} from "./tweenSpriteOpacity";
import {TWEEN_SPRITE_OPACITY_SYSTEMS} from "./tweenSpriteOpacitySystem";
import {TweenSpriteTint, TweenSpriteTintCurve} from "./tweenSpriteTint";
import {TWEEN_SPRITE_TINT_SYSTEMS} from "./tweenSpriteTintSystem";
import {TweenUiImageOpacity, TweenUiImageOpacityCurve} from "./tweenUiImageOpacity";
import {TWEEN_UI_IMAGE_OPACITY_SYSTEMS} from "./tweenUiImageOpacitySystem";
import {TweenUiImageTint, TweenUiImageTintCurve} from "./tweenUiImageTint";
import {TWEEN_UI_IMAGE_TINT_SYSTEMS} from "./tweenUiImageTintSystem";
import {TweenUiOffset, TweenUiOffsetCurve} from "./tweenUiOffset";
import {TWEEN_UI_OFFSET_SYSTEMS} from "./tweenUiOffsetSystem";

const DURATION_MS = 1000;
const HALF_MS = 500;
const QUARTER_MS = 250;
const F32_DIGITS = 6;
const TARGET_X = 10;
const MOVED_X = 2;
const ORIGIN = Vec3.alloc(0, 0, 0);
const TO = Vec3.alloc(TARGET_X, -TARGET_X, 1);
const Z_AXIS = Vec3.alloc(0, 0, 1);
const QUARTER_TURN = Quaternions.qFromAxisAngle(Z_AXIS, Math.PI / 2);
const EIGHTH_TURN = Quaternions.qFromAxisAngle(Z_AXIS, Math.PI / 4);
const HOP_CURVE = new EaseCurve([{time: 0, value: 0, inTangent: 0, outTangent: 2}, {time: 0.5, value: 1, inTangent: 0, outTangent: 0}, {time: 1, value: 0, inTangent: -2, outTangent: 0}]);
const BLACK = Color.hex("#000000"), WHITE = Color.hex("#ffffff"), MID_GREY = Color.hex("#808080"), MAGENTA = Color.hex("#ff00ff"), GAME_TINT = Color.hex("#123456");

interface TweenCase {
    readonly tween: ComponentCtor<TweenComponent>;
    readonly curve: ComponentCtor<TweenCurveComponent>;
    readonly target: ComponentCtor<Component>;
    readonly systems: readonly SystemCtor<System>[];
    readonly current: readonly number[];
    readonly halfway: readonly number[];
    readonly end: readonly number[];

    start(writer: EntityWriteOptions, entity: Entity, options: TweenOptions): TweenComponent;
}

function tweenCase<T extends Component>(target: ComponentCtor<T>, fields: readonly (keyof T)[], options: TweenCase): TweenCase & {values(world: World, entity: Entity): number[], place(world: World, entity: Entity): void} {
    const targetOf = (world: World, entity: Entity) => world.entityManager.getComponent<T>(entity, target)!;
    return {
        ...options,
        values: (world, entity) => fields.map(field => targetOf(world, entity)[field] as number),
        place: (world, entity) => fields.forEach((field, i) => (targetOf(world, entity)[field] as number) = options.current[i]),
    };
}

const XYZ = ["x", "y", "z"] as const;
const CASES = [
    tweenCase(LocalPosition, XYZ, {
        tween: TweenPosition, curve: TweenPositionCurve, target: LocalPosition, systems: TWEEN_POSITION_SYSTEMS,
        current: [2, 4, 6], halfway: [6, -3, 3.5], end: [10, -10, 1],
        start: (writer, entity, options) => TweenPosition.start(writer, entity, TO, DURATION_MS, options),
    }),
    tweenCase(LocalScale, XYZ, {
        tween: TweenScale, curve: TweenScaleCurve, target: LocalScale, systems: TWEEN_SCALE_SYSTEMS,
        current: [1, 2, 3], halfway: [5.5, -4, 2], end: [10, -10, 1],
        start: (writer, entity, options) => TweenScale.start(writer, entity, TO, DURATION_MS, options),
    }),
    tweenCase(LocalRotation, ["x", "y", "z", "w"], {
        tween: TweenRotation, curve: TweenRotationCurve, target: LocalRotation, systems: TWEEN_ROTATION_SYSTEMS,
        current: [0, 0, 0, 1], halfway: Vec.toArray(EIGHTH_TURN), end: Vec.toArray(QUARTER_TURN),
        start: (writer, entity, options) => TweenRotation.start(writer, entity, QUARTER_TURN, DURATION_MS, options),
    }),
    tweenCase(Sprite, ["tint"], {
        tween: TweenSpriteTint, curve: TweenSpriteTintCurve, target: Sprite, systems: TWEEN_SPRITE_TINT_SYSTEMS,
        current: [BLACK], halfway: [MID_GREY], end: [WHITE],
        start: (writer, entity, options) => TweenSpriteTint.start(writer, entity, WHITE, DURATION_MS, options),
    }),
    tweenCase(Sprite, ["opacity"], {
        tween: TweenSpriteOpacity, curve: TweenSpriteOpacityCurve, target: Sprite, systems: TWEEN_SPRITE_OPACITY_SYSTEMS,
        current: [0.5], halfway: [0.25], end: [0],
        start: (writer, entity, options) => TweenSpriteOpacity.start(writer, entity, 0, DURATION_MS, options),
    }),
    tweenCase(UiOffset, ["x", "y"], {
        tween: TweenUiOffset, curve: TweenUiOffsetCurve, target: UiOffset, systems: TWEEN_UI_OFFSET_SYSTEMS,
        current: [2, 6], halfway: [6, 1], end: [10, -4],
        start: (writer, entity, options) => TweenUiOffset.start(writer, entity, Vec2.alloc(10, -4), DURATION_MS, options),
    }),
    tweenCase(UiImage, ["tint"], {
        tween: TweenUiImageTint, curve: TweenUiImageTintCurve, target: UiImage, systems: TWEEN_UI_IMAGE_TINT_SYSTEMS,
        current: [BLACK], halfway: [MID_GREY], end: [WHITE],
        start: (writer, entity, options) => TweenUiImageTint.start(writer, entity, WHITE, DURATION_MS, options),
    }),
    tweenCase(UiImage, ["opacity"], {
        tween: TweenUiImageOpacity, curve: TweenUiImageOpacityCurve, target: UiImage, systems: TWEEN_UI_IMAGE_OPACITY_SYSTEMS,
        current: [0.5], halfway: [0.25], end: [0],
        start: (writer, entity, options) => TweenUiImageOpacity.start(writer, entity, 0, DURATION_MS, options),
    }),
];

function worldWith(systems: readonly SystemCtor<System>[]): World {
    const world = new World({platform: new MemoryPlatform()});
    world.getOrCreateSystem(EntityCommandBufferSystem);
    createSystems(world, systems);
    return world;
}

function expectClose(actual: readonly number[], expected: readonly number[]): void {
    expect(actual.length).toBe(expected.length);
    actual.forEach((value, index) => expect(value).toBeCloseTo(expected[index], F32_DIGITS));
}

for (const {tween, curve, target, systems, current, halfway, end, start, values, place} of CASES) {
    describe(tween.name, () => {
        test("goes from the value at the end of its delay to exactly its target, then leaves", () => {
            const world = worldWith(systems);
            const entity = world.entityManager.createEntity("e", [new target()]);
            const started = start(world.entityManager, entity, {delayMs: HALF_MS});
            expect([started instanceof tween, started.durationMs]).toEqual([true, DURATION_MS]);
            world.step(QUARTER_MS);
            place(world, entity);
            world.step(QUARTER_MS);
            expectClose(values(world, entity), current);
            world.step(HALF_MS);
            expectClose(values(world, entity), halfway);
            expect(world.entityManager.hasComponent(entity, tween)).toBe(true);
            world.step(HALF_MS);
            expect(values(world, entity)).toEqual([...end]);
            expect(world.entityManager.hasComponent(entity, tween)).toBe(false);
        });

        test("follows its curve out and back, and takes the curve component with it; without one it throws naming both", () => {
            const world = worldWith(systems);
            const entity = world.entityManager.createEntity("e", [new target()]);
            place(world, entity);
            start(world.entityManager, entity, {curve: HOP_CURVE});
            world.step(HALF_MS);
            expectClose(values(world, entity), end);
            world.step(HALF_MS);
            expectClose(values(world, entity), current);
            expect([tween, curve].map(type => world.entityManager.hasComponent(entity, type))).toEqual([false, false]);

            const curveless = new tween();
            curveless.ease = Ease.Curve;
            const broken = world.entityManager.createEntity("broken", [new target(), curveless]);
            const expected = `"broken" (entity ${broken}) has a ${tween.name} with ease Curve but no ${curve.name} holding a curve`;
            expect(() => world.step(QUARTER_MS)).toThrow(expected);
            world.entityManager.addComponent(broken, new curve());
            expect(() => world.step(QUARTER_MS)).toThrow(expected);
        });
    });
}

function positionOf(world: World, entity: Entity): number[] {
    return Vec.toArray(world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.xyz);
}

function xAfter(world: World, entity: Entity, stepMs: number): number {
    world.step(stepMs);
    return positionOf(world, entity)[0];
}

function positionTweenOf(world: World, entity: Entity): TweenPosition | undefined {
    return world.entityManager.getComponent<TweenPosition>(entity, TweenPosition);
}

function moving(options?: Parameters<typeof TweenPosition.start>[4]): readonly [World, Entity] {
    const world = worldWith(TWEEN_POSITION_SYSTEMS);
    const entity = world.entityManager.createEntity("mover", [new LocalPosition()]);
    if (options !== undefined) TweenPosition.start(world.entityManager, entity, TO, DURATION_MS, options);
    return [world, entity];
}

describe("tween options", () => {
    test("a given from is used instead of the current value", () => {
        const [world, entity] = moving({from: Vec3.alloc(-TARGET_X, 0, 0)});
        expect(xAfter(world, entity, QUARTER_MS)).toBe(-TARGET_X / 2);
    });

    test("Keep leaves a finished tween that writes nothing more", () => {
        const [world, entity] = moving({onComplete: TweenEnd.Keep});
        world.step(DURATION_MS);
        expect(positionTweenOf(world, entity)!.finished).toBe(true);
        world.entityManager.getComponent<LocalPosition>(entity, LocalPosition)!.x = MOVED_X;
        expect(xAfter(world, entity, HALF_MS)).toBe(MOVED_X);
    });

    test("DestroyEntity destroys the entity after the completing step", () => {
        const [world, entity] = moving({onComplete: TweenEnd.DestroyEntity});
        world.step(HALF_MS);
        expect(world.entityManager.exists(entity)).toBe(true);
        world.step(HALF_MS);
        expect(world.entityManager.exists(entity)).toBe(false);
    });

    test("PingPong goes there and back and never completes", () => {
        const [world, entity] = moving({loop: LoopMode.PingPong});
        expect(Array.from({length: 9}, () => xAfter(world, entity, QUARTER_MS))).toEqual([2.5, 5, 7.5, 10, 7.5, 5, 2.5, 0, 2.5]);
        expect(positionTweenOf(world, entity)!.finished).toBe(false);
    });
});

describe("starting tweens", () => {
    test("a start replaces a running tween and its curve, directly and through a command buffer", () => {
        const [world, entity] = moving({});
        const em = world.entityManager, buffer = commandBufferOf(world);
        const curveOf = () => em.getComponent<TweenPositionCurve>(entity, TweenPositionCurve)?.curve;
        const writers: readonly (readonly [EntityWriteOptions, () => void])[] = [[em, () => undefined], [buffer, () => buffer.playback(em)]];
        for (const [writer, play] of writers) {
            em.getComponent<LocalPosition>(entity, LocalPosition)!.x = 0;
            TweenPosition.start(writer, entity, TO, DURATION_MS, {ease: Ease.QuadIn, curve: HOP_CURVE});
            play();
            expect([positionTweenOf(world, entity)!.ease, curveOf()]).toEqual([Ease.Curve, HOP_CURVE]);
            expect(xAfter(world, entity, HALF_MS)).toBe(TARGET_X);
            TweenPosition.start(writer, entity, ORIGIN, DURATION_MS);
            play();
            expect([positionTweenOf(world, entity)!.ease, curveOf()]).toEqual([Ease.Linear, undefined]);
            expect(xAfter(world, entity, HALF_MS)).toBe(TARGET_X / 2);
        }
    });

    test("a start recorded right after spawning keeps the spawned position", () => {
        const world = worldWith(TWEEN_POSITION_SYSTEMS);
        const buffer = commandBufferOf(world);
        const entity = buffer.createEntity("spawned", [new LocalPosition(MOVED_X, 0, 0)]);
        TweenPosition.start(buffer, entity, TO, DURATION_MS);
        buffer.playback(world.entityManager);
        expect(positionOf(world, entity)).toEqual([MOVED_X, 0, 0]);
        expect(xAfter(world, entity, HALF_MS)).toBe((MOVED_X + TARGET_X) / 2);
    });

    test("transform and offset tweens add a missing target and go from its defaults; sprite and image tweens wait for one", () => {
        const world = worldWith(CASES.flatMap(({systems}) => systems));
        const entities = CASES.map(({start, tween}) => {
            const entity = world.entityManager.createEntity(tween.name);
            start(world.entityManager, entity, {});
            return entity;
        });
        world.step(HALF_MS);
        expect(CASES.map(({target}, i) => world.entityManager.hasComponent(entities[i], target))).toEqual([true, true, true, false, false, true, false, false]);
        const added = CASES.flatMap(({target, values}, i) => world.entityManager.hasComponent(entities[i], target) ? [values(world, entities[i])] : []);
        [[5, -5, 0.5], [5.5, -4.5, 1], Vec.toArray(EIGHTH_TURN), [5, -2]].forEach((halfway, i) => expectClose(added[i], halfway));
        const elapsed = CASES.map(({tween}, i) => world.entityManager.getComponent<TweenComponent>(entities[i], tween)!.elapsedMs);
        expect(elapsed).toEqual([HALF_MS, HALF_MS, HALF_MS, 0, 0, HALF_MS, 0, 0]);
    });

    test("Ease.Curve without a curve throws at the start and writes nothing, and a curve is ignored for any other ease", () => {
        const [world, entity] = moving();
        expect(() => TweenPosition.start(world.entityManager, entity, ORIGIN, DURATION_MS, {ease: Ease.Curve})).toThrow("ease is Ease.Curve but no curve was given");
        expect(positionTweenOf(world, entity)).toBeUndefined();
        TweenPosition.start(world.entityManager, entity, TO, DURATION_MS);
        world.entityManager.addComponent(entity, new TweenPositionCurve(HOP_CURVE));
        expect(xAfter(world, entity, QUARTER_MS)).toBe(TARGET_X / 4);
    });
});

describe("tween values", () => {
    test("TweenRotation takes the shorter way when the target is in the opposite hemisphere", () => {
        const world = worldWith(TWEEN_ROTATION_SYSTEMS);
        const entity = world.entityManager.createEntity("spinner", [new LocalRotation()]);
        const to = Vec.of<4>(Vec.toArray(QUARTER_TURN).map(value => -value));
        TweenRotation.start(world.entityManager, entity, to, DURATION_MS);
        const rotationAfter = (stepMs: number) => {
            world.step(stepMs);
            return Vec.toArray(world.entityManager.getComponent<LocalRotation>(entity, LocalRotation)!.xyzw);
        };
        expectClose(rotationAfter(HALF_MS), Vec.toArray(EIGHTH_TURN));
        expect(rotationAfter(HALF_MS)).toEqual(Vec.toArray(to));
    });

    test("an eased position that overshoots still lands exactly on its target", () => {
        const world = worldWith(TWEEN_POSITION_SYSTEMS);
        const entity = world.entityManager.createEntity("mover", [new LocalPosition()]);
        const to = Vec3.alloc(0.1, 0.2, 0.3);
        TweenPosition.start(world.entityManager, entity, to, DURATION_MS, {ease: Ease.ElasticOut});
        world.step(HALF_MS);
        world.step(HALF_MS);
        expect(positionOf(world, entity)).toEqual(Vec.toArray(to));
    });

    test("lerpPackedRgb rounds each channel, and carries overshoot past the ends clamped per channel", () => {
        expect([0, 0.25, 0.5, 1].map(t => lerpPackedRgb(Color.hex("#fe01a7"), Color.hex("#7f8081"), t))).toEqual([Color.hex("#fe01a7"), Color.hex("#de219e"), Color.hex("#bf4194"), Color.hex("#7f8081")]);
        expect([lerpPackedRgb(MID_GREY, MAGENTA, 1.5), lerpPackedRgb(MID_GREY, MAGENTA, -0.5)]).toEqual([MAGENTA, Color.hex("#41c041")]);
    });

    test("lerpOpacity clamps to 0-1", () => {
        expect([lerpOpacity(0, 1, 1.5), lerpOpacity(1, 0, 1.5), lerpOpacity(0, 1, 0.25)]).toEqual([1, 0, 0.25]);
    });
});

class GameTintSystem extends System {
    private readonly sprites = this.createEntityQuery([Sprite]);

    override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    onUpdate(): void {
        this.sprites.stream({write: {sprite: Sprite}}).consume(({sprite}) => {
            sprite.tint = GAME_TINT;
        });
    }
}

describe("tweens among other systems", () => {
    test("sprite tweens run after game logic, so a running tween owns the sprite's value", () => {
        const world = worldWith([...TWEEN_SPRITE_TINT_SYSTEMS, GameTintSystem]);
        const entity = world.entityManager.createEntity("sprite", [new Sprite()]);
        TweenSpriteTint.start(world.entityManager, entity, WHITE, DURATION_MS, {from: BLACK});
        const tintAfter = (stepMs: number) => {
            world.step(stepMs);
            return world.entityManager.getComponent<Sprite>(entity, Sprite)!.tint;
        };
        expect([tintAfter(HALF_MS), tintAfter(HALF_MS), tintAfter(HALF_MS)]).toEqual([MID_GREY, WHITE, GAME_TINT]);
    });

    test("an image root is drawn at its tweened position, tint and opacity in the same step", () => {
        const world = worldWith([...TWEEN_UI_OFFSET_SYSTEMS, ...TWEEN_UI_IMAGE_OPACITY_SYSTEMS, ...TWEEN_UI_IMAGE_TINT_SYSTEMS, UiDrawListSystem]);
        const em = world.entityManager;
        const screenSize = em.getComponent<ScreenSize>(em.createEntity("camera", [new Camera()]), ScreenSize)!;
        [screenSize.x, screenSize.y] = [40, 12];
        const image = new UiImage();
        image.image = SpriteImage.solid(1, 1, WHITE);
        const entity = em.createEntity("badge", [image, new UiOffset()]);
        TweenUiOffset.start(em, entity, Vec2.alloc(20, 8), DURATION_MS, {from: Vec2.alloc(4, 2)});
        TweenUiImageOpacity.start(em, entity, 0, DURATION_MS);
        TweenUiImageTint.start(em, entity, BLACK, DURATION_MS, {from: MAGENTA});
        const drawnAfter = (stepMs: number): number[] => {
            world.step(stepMs);
            const {kinds, geometry, tints, opacities} = world.resources.get(UiDrawList);
            const command = kinds.indexOf(UI_DRAW_IMAGE), base = command * UI_DRAW_FLOATS;
            return [geometry[base + UI_DRAW_X], geometry[base + UI_DRAW_Y], tints[command], opacities[command]];
        };
        expect(drawnAfter(HALF_MS)).toEqual([12, 5, Color.hex("#800080"), 0.5]);
        expect(drawnAfter(HALF_MS)).toEqual([20, 8, BLACK, 0]);
    });
});
