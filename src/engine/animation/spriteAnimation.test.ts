import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Entity} from "../core";
import {createSystems} from "../core/createSystems";
import {EntityQuery} from "../core/entityQuery";
import {Sprite} from "../rendering/2d/sprite";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {LoopMode} from "./loopMode";
import {SpriteAnimation, SpriteAnimationClip} from "./spriteAnimation";
import {FRAME_ANIMATION_PRIORITY} from "./frameAnimator";
import {SPRITE_ANIMATION_SYSTEMS} from "./spriteAnimationSystem";
import {SpriteAnimator} from "./spriteAnimator";

const FIRST = SpriteImage.solid(1, 1, 0xFF0000);
const SECOND = SpriteImage.solid(1, 1, 0x00FF00);
const THIRD = SpriteImage.solid(1, 1, 0x0000FF);
const WALK = "walk";
const BURST = "burst";
const ANIMATION_PATH = "sprites/coin.spriteanim.json";
const RESTART = {restart: true};
const HELD = 0;
const BACKWARD = -1;

function clips(): SpriteAnimationClip[] {
    return [
        new SpriteAnimationClip(WALK, [FIRST, SECOND, THIRD], [100, 50, 200], LoopMode.Loop),
        new SpriteAnimationClip(BURST, [FIRST, SECOND], [100, 100], LoopMode.Once),
    ];
}

const ANIMATION = new SpriteAnimation(clips());

interface Animated {
    readonly world: World;
    readonly entity: Entity;
    readonly animator: SpriteAnimator;
    readonly sprite: Sprite;
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, SPRITE_ANIMATION_SYSTEMS);
    return world;
}

function animated(animator: SpriteAnimator, world: World = newWorld()): Animated {
    const entity = world.entityManager.createEntity("coin", [new Sprite(), animator]);
    const em = world.entityManager;
    return {world, entity, animator: em.getComponent<SpriteAnimator>(entity, SpriteAnimator)!, sprite: em.getComponent<Sprite>(entity, Sprite)!};
}

function shown({animator, sprite}: Animated): [number, number, SpriteImage | undefined] {
    return [animator.timeMs, animator.frame, sprite.image];
}

describe("SpriteAnimation", () => {
    test("the empty clip name means the first clip, and unknown names give undefined", () => {
        expect(ANIMATION.clipNames).toEqual([WALK, BURST]);
        expect(ANIMATION.clipNamed("")!.name).toBe(WALK);
        expect(ANIMATION.clipNamed(BURST)!.name).toBe(BURST);
        expect(ANIMATION.clipNamed("fly")).toBeUndefined();
        expect(ANIMATION.sourcePath).toBeUndefined();
        expect(Object.isFrozen(ANIMATION)).toBe(true);
    });

    test("an animation needs at least one clip and unique clip names", () => {
        expect(() => new SpriteAnimation([])).toThrow("Unsaved sprite animation: needs at least one clip");
        const [walk] = clips();
        expect(() => new SpriteAnimation([walk, walk], ANIMATION_PATH)).toThrow(`Sprite animation "${ANIMATION_PATH}": has two clips named "${WALK}"`);
    });
});

describe("SpriteAnimationSystem", () => {
    test("runs in the root group after physics and before rendering", () => {
        const world = newWorld();
        expect(FRAME_ANIMATION_PRIORITY).toBe(200);
        expect(world.rootSystemGroup!.systems.includes(world.tryGetSystem(SPRITE_ANIMATION_SYSTEMS[0])!)).toBe(true);
    });

    test("frames advance with variable durations and the sprite image follows", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        coin.world.step(50);
        expect(shown(coin)).toEqual([50, 0, FIRST]);
        coin.world.step(50);
        expect(shown(coin)).toEqual([100, 1, SECOND]);
        coin.world.step(50);
        expect(shown(coin)).toEqual([150, 2, THIRD]);
        coin.world.step(199);
        expect(shown(coin)).toEqual([349, 2, THIRD]);
        coin.world.step(1);
        expect(shown(coin)).toEqual([0, 0, FIRST]);
        expect(coin.animator.playing).toBe(true);
    });

    test("speed scales the step and speed 0 holds the frame", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        coin.animator.speed = 2;
        coin.world.step(50);
        expect(shown(coin)).toEqual([100, 1, SECOND]);
        coin.animator.speed = HELD;
        coin.world.step(500);
        coin.world.step(500);
        expect(shown(coin)).toEqual([100, 1, SECOND]);
    });

    test("negative speed plays backwards and wraps past the start", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        coin.animator.speed = BACKWARD;
        coin.world.step(50);
        expect(shown(coin)).toEqual([300, 2, THIRD]);
        coin.world.step(200);
        expect(shown(coin)).toEqual([100, 1, SECOND]);
        coin.world.step(50);
        expect(shown(coin)).toEqual([50, 0, FIRST]);
    });

    test("a Once clip stops on its last frame and stays there", () => {
        const coin = animated(new SpriteAnimator(ANIMATION, BURST));
        coin.world.step(150);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([true, 150, 1, SECOND]);
        coin.world.step(100);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([false, 200, 1, SECOND]);
        coin.world.step(100);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([false, 200, 1, SECOND]);
    });

    test("a Once clip played backwards starts at its end and stops on its first frame", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        coin.animator.speed = BACKWARD;
        coin.animator.play(BURST);
        expect(coin.animator.timeMs).toBe(200);
        coin.world.step(150);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([true, 50, 0, FIRST]);
        coin.world.step(100);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([false, 0, 0, FIRST]);
    });

    test("play switches clips from the start, keeps the time for the same clip unless restarted, and stop holds the frame", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        coin.world.step(120);
        coin.animator.play(BURST);
        expect([coin.animator.clip, coin.animator.timeMs, coin.animator.playing]).toEqual([BURST, 0, true]);
        coin.world.step(150);
        coin.animator.play(BURST);
        expect(coin.animator.timeMs).toBe(150);
        coin.animator.stop();
        coin.world.step(100);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([false, 150, 1, SECOND]);
        coin.animator.play(BURST, RESTART);
        expect([coin.animator.playing, coin.animator.timeMs]).toEqual([true, 0]);
        coin.world.step(10);
        expect(shown(coin)).toEqual([10, 0, FIRST]);
    });

    test("a stopped animator shows the frame at its time", () => {
        const animator = new SpriteAnimator(ANIMATION);
        animator.stop();
        animator.timeMs = 120;
        const coin = animated(animator);
        coin.world.step(1000);
        expect([coin.animator.playing, ...shown(coin)]).toEqual([false, 120, 1, SECOND]);
    });

    test("an animator without an animation leaves the sprite alone", () => {
        const world = newWorld();
        const entity = world.entityManager.createEntity("coin", [new Sprite(THIRD), new SpriteAnimator()]);
        world.step(100);
        expect(world.entityManager.getComponent<Sprite>(entity, Sprite)!.image).toBe(THIRD);
    });

    test("a held frame does not stamp the Sprite column, a new frame does", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        const sprites = new EntityQuery(coin.world, [Sprite]);
        coin.world.step(10);
        const mark = coin.world.changeStamps.advance();
        coin.world.step(10);
        expect(sprites.stream({read: {sprite: Sprite}}, {filterLastUpdated: mark}).hasAny()).toBe(false);
        coin.world.step(100);
        expect(shown(coin)).toEqual([120, 1, SECOND]);
        expect(sprites.stream({read: {sprite: Sprite}}, {filterLastUpdated: mark}).hasAny()).toBe(true);
    });

    test("an unknown clip throws naming the entity, the clip, the animation and its clips", () => {
        const unsaved = animated(new SpriteAnimator(ANIMATION, "fly"));
        expect(() => unsaved.world.step(10))
            .toThrow(`"coin" (entity ${unsaved.entity}) plays the clip "fly", which an unsaved sprite animation does not have; its clips are "${WALK}", "${BURST}"`);
        const saved = animated(new SpriteAnimator(new SpriteAnimation(clips(), ANIMATION_PATH), "fly"));
        expect(() => saved.world.step(10))
            .toThrow(`"coin" (entity ${saved.entity}) plays the clip "fly", which the sprite animation "${ANIMATION_PATH}" does not have; its clips are "${WALK}", "${BURST}"`);
    });

    test("an animator without a Sprite throws naming the entity", () => {
        const world = newWorld();
        const ghost = world.entityManager.createEntity("ghost", [new SpriteAnimator(ANIMATION)]);
        expect(() => world.step(10)).toThrow(`"ghost" (entity ${ghost}) has SpriteAnimator but no Sprite`);
    });
});
