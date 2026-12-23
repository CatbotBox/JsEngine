import {describe, expect, test} from "../testing/harness";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {World} from "../core";
import type {Entity} from "../core";
import {createSystems} from "../core/createSystems";
import {EntityQuery} from "../core/entityQuery";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {Sprite} from "../rendering/2d/sprite";
import {SpriteImage} from "../rendering/2d/spriteImage";
import {LoopMode} from "./loopMode";
import {resolveSpriteAnimation, SpriteAnimation, SpriteAnimationClip} from "./spriteAnimation";
import type {SpriteAnimationClipSource, SpriteSheetRegion} from "./spriteAnimationFile";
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
const REGION_FRAME_MS = 100;
const REGIONS_SHEET_PATH = "sprites/packed.pattern.json";
const REGIONS_SHEET_ROWS = ["abc.d", "efg.h", "....i"];
const REGIONS_PALETTE: Readonly<Record<string, number>> = {a: 0x100000, b: 0x200000, c: 0x300000, d: 0x400000, e: 0x500000, f: 0x600000, g: 0x700000, h: 0x800000, i: 0x900000};
const PACKED_REGIONS: readonly SpriteSheetRegion[] = [{x: 0, y: 0, width: 3, height: 2}, {x: 4, y: 0, width: 1, height: 3}, {x: 1, y: 1, width: 2, height: 1}];

function clips(): SpriteAnimationClip[] {
    return [
        new SpriteAnimationClip(WALK, [FIRST, SECOND, THIRD], [100, 50, 200], LoopMode.Loop),
        new SpriteAnimationClip(BURST, [FIRST, SECOND], [100, 100], LoopMode.Once),
    ];
}

const ANIMATION = new SpriteAnimation(clips());

function regionsClip(name: string, frames: readonly number[], flipX: boolean): SpriteAnimationClipSource {
    return {name, frames, frameDurationsMs: frames.map(() => REGION_FRAME_MS), loop: LoopMode.Loop, flipX};
}

function resolvedRegions(regions: readonly SpriteSheetRegion[], clipSources: readonly SpriteAnimationClipSource[]): SpriteAnimation {
    const sheet = SpriteImage.fromPattern(REGIONS_SHEET_ROWS, REGIONS_PALETTE);
    return resolveSpriteAnimation({source: {sheet: REGIONS_SHEET_PATH, regions}, clips: clipSources}, () => sheet, ANIMATION_PATH);
}

function regionPixels(rows: readonly string[]): number[] {
    return [...SpriteImage.fromPattern(rows, REGIONS_PALETTE).rgba];
}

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

describe("resolving sheet regions", () => {
    test("each frame is its packed region, whatever its size, and flipX mirrors it once per region", () => {
        const animation = resolvedRegions(PACKED_REGIONS, [regionsClip("all", [0, 1, 2], false), regionsClip("mirror", [2, 0, 2], true), regionsClip("again", [1, 0], false)]);
        const all = animation.clipNamed("all")!, mirror = animation.clipNamed("mirror")!, again = animation.clipNamed("again")!;
        expect(all.frames.map(frame => [frame.sizeX, frame.sizeY])).toEqual([[3, 2], [1, 3], [2, 1]]);
        expect(all.frames.map(frame => [...frame.rgba])).toEqual([regionPixels(["abc", "efg"]), regionPixels(["d", "h", "i"]), regionPixels(["fg"])]);
        expect(mirror.frames.map(frame => [...frame.rgba])).toEqual([regionPixels(["gf"]), regionPixels(["cba", "gfe"]), regionPixels(["gf"])]);
        expect(mirror.frames[2]).toBe(mirror.frames[0]);
        expect([again.frames[0], again.frames[1]]).toEqual([all.frames[1], all.frames[0]]);
        expect(again.frames[0]).toBe(all.frames[1]);
    });

    test("a region outside the sheet, or a frame past the last region, throws naming the animation", () => {
        const outside = [PACKED_REGIONS[0], {x: 3, y: 1, width: 3, height: 1}];
        expect(() => resolvedRegions(outside, [regionsClip("all", [0], false)]))
            .toThrow(`Sprite animation "${ANIMATION_PATH}": region 1 (x 3, y 1, 3x1) lies outside the 5x3 sheet "${REGIONS_SHEET_PATH}"`);
        expect(() => resolvedRegions(PACKED_REGIONS, [regionsClip("far", [3], false)]))
            .toThrow(`Sprite animation "${ANIMATION_PATH}": clip "far" uses frame 3, but the source has 3 frames`);
    });
});

describe("SpriteAnimationSystem", () => {
    test("runs in the root group after physics and before rendering", () => {
        const world = newWorld();
        const root = world.rootSystemGroup!.systems;
        const system = world.tryGetSystem(SPRITE_ANIMATION_SYSTEMS[0])!;
        const afterPhysics = world.getOrCreateSystem(AfterPhysicsSystemGroup);
        const rendering = world.getOrCreateSystem(RenderingSystemGroup);
        expect(root.indexOf(afterPhysics)).toBeLessThan(root.indexOf(system));
        expect(root.indexOf(system)).toBeLessThan(root.indexOf(rendering));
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

    test("an image replaced from outside is put back on the next tick", () => {
        const coin = animated(new SpriteAnimator(ANIMATION));
        coin.world.step(10);
        coin.sprite.image = THIRD;
        coin.world.step(10);
        expect(shown(coin)).toEqual([20, 0, FIRST]);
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
