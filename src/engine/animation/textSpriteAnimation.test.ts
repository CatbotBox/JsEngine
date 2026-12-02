import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Entity} from "../core";
import {createSystems} from "../core/createSystems";
import {EntityQuery} from "../core/entityQuery";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {TextSprite} from "../rendering/textSprite";
import {LoopMode} from "./loopMode";
import {resolveTextAnimation, TextAnimation, TextAnimationClip} from "./textAnimation";
import type {TextAnimationFrame} from "./textAnimation";
import {TEXT_SPRITE_ANIMATION_SYSTEMS} from "./textSpriteAnimationSystem";
import {TextSpriteAnimator} from "./textSpriteAnimator";

const FIRST: TextAnimationFrame = Object.freeze(["A1", "a1"]);
const SECOND: TextAnimationFrame = Object.freeze(["B2", "b2"]);
const THIRD: TextAnimationFrame = Object.freeze(["C3", "c3"]);
const STILL = ["--"];
const WAVE = "wave";
const FLAP = "flap";
const BURST = "burst";
const ANIMATION_PATH = "text/flag.textanim.json";
const RESTART = {restart: true};
const HELD = 0;
const BACKWARD = -1;

function clips(): TextAnimationClip[] {
    return [
        new TextAnimationClip(WAVE, [FIRST, SECOND, THIRD], [100, 50, 200], LoopMode.Loop),
        new TextAnimationClip(FLAP, [FIRST, SECOND, THIRD], [10, 20, 30], LoopMode.PingPong),
        new TextAnimationClip(BURST, [FIRST, SECOND], [100, 100], LoopMode.Once),
    ];
}

const ANIMATION = new TextAnimation(clips());

interface Animated {
    readonly world: World;
    readonly entity: Entity;
    readonly animator: TextSpriteAnimator;
    readonly textSprite: TextSprite;
}

function newWorld(): World {
    const world = new World({platform: new MemoryPlatform()});
    createSystems(world, TEXT_SPRITE_ANIMATION_SYSTEMS);
    return world;
}

function animated(animator: TextSpriteAnimator, world: World = newWorld()): Animated {
    const entity = world.entityManager.createEntity("flag", [new TextSprite(), animator]);
    const em = world.entityManager;
    return {world, entity, animator: em.getComponent<TextSpriteAnimator>(entity, TextSpriteAnimator)!, textSprite: em.getComponent<TextSprite>(entity, TextSprite)!};
}

function shown({animator, textSprite}: Animated): [number, number, readonly string[]] {
    return [animator.timeMs, animator.frame, textSprite.image];
}

function framesOver(flag: Animated, stepsMs: readonly number[]): number[] {
    return stepsMs.map(stepMs => {
        flag.world.step(stepMs);
        return flag.animator.frame;
    });
}

describe("TextAnimation", () => {
    test("the empty clip name means the first clip, and unknown names give undefined", () => {
        expect(ANIMATION.clipNames).toEqual([WAVE, FLAP, BURST]);
        expect(ANIMATION.clipNamed("")!.name).toBe(WAVE);
        expect(ANIMATION.clipNamed(BURST)!.name).toBe(BURST);
        expect(ANIMATION.clipNamed("fly")).toBeUndefined();
        expect(ANIMATION.sourcePath).toBeUndefined();
        expect(Object.isFrozen(ANIMATION)).toBe(true);
    });

    test("an animation needs at least one clip and unique clip names", () => {
        expect(() => new TextAnimation([])).toThrow("Unsaved text animation: needs at least one clip");
        const [wave] = clips();
        expect(() => new TextAnimation([wave, wave], ANIMATION_PATH)).toThrow(`Text animation "${ANIMATION_PATH}": has two clips named "${WAVE}"`);
    });

    test("a clip needs frames, one duration per frame, and finite positive durations", () => {
        expect(() => new TextAnimationClip("empty", [], [], LoopMode.Loop)).toThrow(`TextAnimationClip "empty": needs at least one frame`);
        expect(() => new TextAnimationClip("short", [FIRST, SECOND], [100], LoopMode.Loop)).toThrow(`TextAnimationClip "short": has 2 frames but 1 frame durations`);
        expect(() => new TextAnimationClip("zero", [FIRST], [0], LoopMode.Loop)).toThrow(`TextAnimationClip "zero": frame duration 0 must be a finite number of ms > 0, got 0`);
        const clip = new TextAnimationClip("ok", [FIRST, SECOND], [30, 40], LoopMode.Once);
        expect([clip.durationMs, Object.isFrozen(clip), Object.isFrozen(clip.frames)]).toEqual([70, true, true]);
    });

    test("resolving a source freezes each frame once and shares it between clips", () => {
        const animation = resolveTextAnimation({
            frames: [["a"], ["b"]],
            clips: [
                {name: "ab", frames: [0, 1], frameDurationsMs: [10, 10], loop: LoopMode.Loop},
                {name: "ba", frames: [1, 0, 1], frameDurationsMs: [10, 10, 10], loop: LoopMode.Once},
            ],
        }, ANIMATION_PATH);
        const ab = animation.clipNamed("ab")!, ba = animation.clipNamed("ba")!;
        expect(animation.sourcePath).toBe(ANIMATION_PATH);
        expect(ab.frames).toEqual([["a"], ["b"]]);
        expect(ba.frames[0]).toBe(ab.frames[1]);
        expect(ba.frames[2]).toBe(ab.frames[1]);
        expect(ba.frames[1]).toBe(ab.frames[0]);
        expect(Object.isFrozen(ab.frames[0])).toBe(true);
    });
});

describe("TextSpriteAnimationSystem", () => {
    test("runs in the root group after physics and before rendering", () => {
        const world = newWorld();
        const root = world.rootSystemGroup!.systems;
        const system = world.tryGetSystem(TEXT_SPRITE_ANIMATION_SYSTEMS[0])!;
        const afterPhysics = world.getOrCreateSystem(AfterPhysicsSystemGroup);
        const rendering = world.getOrCreateSystem(RenderingSystemGroup);
        expect(root.indexOf(afterPhysics)).toBeLessThan(root.indexOf(system));
        expect(root.indexOf(system)).toBeLessThan(root.indexOf(rendering));
    });

    test("frames advance with variable durations and the text sprite image follows by reference", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        flag.world.step(50);
        expect(shown(flag)).toEqual([50, 0, FIRST]);
        expect(flag.textSprite.image).toBe(FIRST);
        expect(flag.textSprite.rowAt(1).width).toBe(2);
        flag.world.step(50);
        expect(shown(flag)).toEqual([100, 1, SECOND]);
        flag.world.step(50);
        expect(shown(flag)).toEqual([150, 2, THIRD]);
        flag.world.step(199);
        expect(shown(flag)).toEqual([349, 2, THIRD]);
        flag.world.step(1);
        expect(shown(flag)).toEqual([0, 0, FIRST]);
        expect(flag.textSprite.image).toBe(FIRST);
        expect(flag.animator.playing).toBe(true);
    });

    test("a PingPong clip plays forward then back without repeating its end frames", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION, FLAP));
        expect(framesOver(flag, [0, 10, 20, 30, 20, 10])).toEqual([0, 1, 2, 1, 0, 1]);
        expect(flag.textSprite.image).toBe(SECOND);
    });

    test("speed scales the step and speed 0 holds the frame", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        flag.animator.speed = 2;
        flag.world.step(50);
        expect(shown(flag)).toEqual([100, 1, SECOND]);
        flag.animator.speed = HELD;
        flag.world.step(500);
        expect(shown(flag)).toEqual([100, 1, SECOND]);
    });

    test("negative speed plays backwards and wraps past the start", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        flag.animator.speed = BACKWARD;
        flag.world.step(50);
        expect(shown(flag)).toEqual([300, 2, THIRD]);
        flag.world.step(200);
        expect(shown(flag)).toEqual([100, 1, SECOND]);
    });

    test("a Once clip stops on its last frame and stays there", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION, BURST));
        flag.world.step(150);
        expect([flag.animator.playing, ...shown(flag)]).toEqual([true, 150, 1, SECOND]);
        flag.world.step(100);
        expect([flag.animator.playing, ...shown(flag)]).toEqual([false, 200, 1, SECOND]);
        flag.world.step(100);
        expect([flag.animator.playing, ...shown(flag)]).toEqual([false, 200, 1, SECOND]);
    });

    test("a Once clip played backwards starts at its end and stops on its first frame", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        flag.animator.speed = BACKWARD;
        flag.animator.play(BURST);
        expect(flag.animator.timeMs).toBe(200);
        flag.world.step(250);
        expect([flag.animator.playing, ...shown(flag)]).toEqual([false, 0, 0, FIRST]);
    });

    test("play switches clips from the start, keeps the time for the same clip unless restarted, and stop holds the frame", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        flag.world.step(120);
        flag.animator.play(BURST);
        expect([flag.animator.clip, flag.animator.timeMs, flag.animator.playing]).toEqual([BURST, 0, true]);
        flag.world.step(150);
        flag.animator.play(BURST);
        expect(flag.animator.timeMs).toBe(150);
        flag.animator.stop();
        flag.world.step(100);
        expect([flag.animator.playing, ...shown(flag)]).toEqual([false, 150, 1, SECOND]);
        flag.animator.play(BURST, RESTART);
        expect([flag.animator.playing, flag.animator.timeMs]).toEqual([true, 0]);
        flag.world.step(10);
        expect(shown(flag)).toEqual([10, 0, FIRST]);
    });

    test("an animator without an animation leaves the text sprite alone", () => {
        const world = newWorld();
        const textSprite = new TextSprite();
        textSprite.image = STILL;
        const entity = world.entityManager.createEntity("flag", [textSprite, new TextSpriteAnimator()]);
        world.step(100);
        expect(world.entityManager.getComponent<TextSprite>(entity, TextSprite)!.image).toBe(STILL);
    });

    test("a held frame does not stamp the TextSprite column, a new frame does", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        const textSprites = new EntityQuery(flag.world, [TextSprite]);
        flag.world.step(10);
        const mark = flag.world.changeStamps.advance();
        flag.world.step(10);
        expect(textSprites.stream({read: {textSprite: TextSprite}}, {filterLastUpdated: mark}).hasAny()).toBe(false);
        flag.world.step(100);
        expect(shown(flag)).toEqual([120, 1, SECOND]);
        expect(textSprites.stream({read: {textSprite: TextSprite}}, {filterLastUpdated: mark}).hasAny()).toBe(true);
    });

    test("an image replaced from outside is put back on the next tick", () => {
        const flag = animated(new TextSpriteAnimator(ANIMATION));
        flag.world.step(10);
        flag.textSprite.image = STILL;
        flag.world.step(10);
        expect(shown(flag)).toEqual([20, 0, FIRST]);
    });

    test("an unknown clip throws naming the entity, the clip, the animation and its clips", () => {
        const unsaved = animated(new TextSpriteAnimator(ANIMATION, "fly"));
        expect(() => unsaved.world.step(10))
            .toThrow(`"flag" (entity ${unsaved.entity}) plays the clip "fly", which an unsaved text animation does not have; its clips are "${WAVE}", "${FLAP}", "${BURST}"`);
        const saved = animated(new TextSpriteAnimator(new TextAnimation(clips(), ANIMATION_PATH), "fly"));
        expect(() => saved.world.step(10))
            .toThrow(`"flag" (entity ${saved.entity}) plays the clip "fly", which the text animation "${ANIMATION_PATH}" does not have; its clips are "${WAVE}", "${FLAP}", "${BURST}"`);
    });

    test("an animator without a TextSprite throws naming the entity", () => {
        const world = newWorld();
        const ghost = world.entityManager.createEntity("ghost", [new TextSpriteAnimator(ANIMATION)]);
        expect(() => world.step(10)).toThrow(`"ghost" (entity ${ghost}) has TextSpriteAnimator but no TextSprite to show its frames: add a TextSprite`);
    });
});
