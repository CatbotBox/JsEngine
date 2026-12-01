import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import {Unchanged} from "../core/entityQueryStream";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {Sprite} from "../rendering/2d/sprite";
import {advanceFrameAnimator, missingFrameTargetError, unknownClipError} from "./frameAnimator";
import {SPRITE_ANIMATION_NOUN} from "./spriteAnimation";
import {SpriteAnimator} from "./spriteAnimator";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

const NO_STEP_MS = 0;
const ANIMATOR_NAME = "SpriteAnimator";
const FRAME_TARGET_NAME = "Sprite";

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

    protected override systemGroup() {
        return RootSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SimulationSystemGroup, AfterPhysicsSystemGroup];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [TransformInterpolationCaptureSystem, EntityCommandBufferSystem];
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
        if (clip === undefined) throw unknownClipError(entityLabel(this.world, row.entity), animator.clip, SPRITE_ANIMATION_NOUN, animation);
        const image = clip.frames[advanceFrameAnimator(animator, clip, this.updateStepMs)];
        const sprite = row.sprite;
        if (sprite.image === image) return Unchanged;
        sprite.image = image;
        return undefined;
    };

    private readonly throwMissingSprite = (row: UnspritedAnimatorRow): never => {
        throw missingFrameTargetError(entityLabel(this.world, row.entity), ANIMATOR_NAME, FRAME_TARGET_NAME);
    };
}

export const SPRITE_ANIMATION_SYSTEMS: readonly SystemCtor<System>[] = [SpriteAnimationSystem];
