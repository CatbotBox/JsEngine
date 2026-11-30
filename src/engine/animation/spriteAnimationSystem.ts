import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import {Unchanged} from "../core/entityQueryStream";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {Sprite} from "../rendering/2d/sprite";
import type {SpriteAnimation} from "./spriteAnimation";
import {clipFrameAt, isClipFinished, wrappedClipTimeMs} from "./spriteAnimationTiming";
import {SpriteAnimator} from "./spriteAnimator";

export const SPRITE_ANIMATION_PRIORITY = 200;

const NO_STEP_MS = 0;

interface AnimatedSpriteRow {
    readonly entity: Entity;
    readonly animator: SpriteAnimator;
    readonly sprite: Sprite;
}

interface UnspritedAnimatorRow {
    readonly entity: Entity;
}

export class SpriteAnimationSystem extends System {
    private readonly animated = this.createEntityQuery([SpriteAnimator, Sprite]);
    private readonly unsprited = this.createEntityQuery([SpriteAnimator], [Sprite]);
    private updateStepMs = NO_STEP_MS;

    override priority(): number {
        return SPRITE_ANIMATION_PRIORITY;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.animated);
        this.requireAnyForUpdate(this.unsprited);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    onUpdate(): void {
        if (this.unsprited.hasEntity()) this.unsprited.stream({read: {animator: SpriteAnimator}}, {includeEntity: true}).consume(this.throwMissingSprite);
        this.updateStepMs = this.stepMs();
        this.animated.stream({write: {animator: SpriteAnimator, sprite: Sprite}}, {includeEntity: true}).consume(this.advance);
    }

    private readonly advance = (row: AnimatedSpriteRow): typeof Unchanged | undefined => {
        const animator = row.animator, animation = animator.animation;
        if (animation === undefined) return Unchanged;
        const clip = animation.clipNamed(animator.clip);
        if (clip === undefined) this.throwUnknownClip(row.entity, animator.clip, animation);
        const speed = animator.speed;
        let timeMs = animator.timeMs;
        if (animator.playing) timeMs += this.updateStepMs * speed;
        timeMs = wrappedClipTimeMs(clip, timeMs);
        animator.timeMs = timeMs;
        if (isClipFinished(clip, timeMs, speed)) animator.playing = false;
        const frame = clipFrameAt(clip, timeMs);
        animator.frame = frame;
        const image = clip.frames[frame];
        const sprite = row.sprite;
        if (sprite.image === image) return Unchanged;
        sprite.image = image;
        return undefined;
    };

    private readonly throwMissingSprite = (row: UnspritedAnimatorRow): never => {
        throw new Error(`${entityLabel(this.world, row.entity)} has SpriteAnimator but no Sprite to show its frames: add a Sprite`);
    };

    private throwUnknownClip(entity: Entity, clipName: string, animation: SpriteAnimation): never {
        const source = animation.sourcePath === undefined ? "an unsaved sprite animation" : `the sprite animation "${animation.sourcePath}"`;
        const clipNames = animation.clipNames.map(name => `"${name}"`).join(", ");
        throw new Error(`${entityLabel(this.world, entity)} plays the clip "${clipName}", which ${source} does not have; its clips are ${clipNames}`);
    }
}

export const SPRITE_ANIMATION_SYSTEMS: readonly SystemCtor<System>[] = [SpriteAnimationSystem];
