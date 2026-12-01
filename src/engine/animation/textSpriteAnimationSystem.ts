import type {Entity} from "../core/entity";
import {entityLabel} from "../core/entityLabel";
import {Unchanged} from "../core/entityQueryStream";
import {RootSystemGroup} from "../core/rootSystemGroup";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {TextSprite} from "../rendering/textSprite";
import {advanceFrameAnimator, missingFrameTargetError, unknownClipError} from "./frameAnimator";
import {TEXT_ANIMATION_NOUN} from "./textAnimation";
import {TextSpriteAnimator} from "./textSpriteAnimator";
import {AfterPhysicsSystemGroup} from "../physics/afterPhysicsSystemGroup";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import {SimulationSystemGroup} from "../core/simulationSystemGroup";
import {TransformInterpolationCaptureSystem} from "../rendering/transformInterpolationCaptureSystem";

const NO_STEP_MS = 0;
const ANIMATOR_NAME = "TextSpriteAnimator";
const FRAME_TARGET_NAME = "TextSprite";

interface AnimatedTextSpriteRow {
    readonly entity: Entity;
    readonly animator: TextSpriteAnimator;
    readonly textSprite: TextSprite;
}

interface UntextedAnimatorRow {
    readonly entity: Entity;
}

export class TextSpriteAnimationSystem extends System {
    private readonly animated = this.createEntityQuery([TextSpriteAnimator, TextSprite]);
    private readonly untexted = this.createEntityQuery([TextSpriteAnimator], [TextSprite]);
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
        this.requireAnyForUpdate(this.untexted);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    onUpdate(): void {
        if (this.untexted.hasEntity()) this.untexted.stream({read: {animator: TextSpriteAnimator}}, {includeEntity: true}).consume(this.throwMissingTextSprite);
        this.updateStepMs = this.stepMs();
        this.animated.stream({write: {animator: TextSpriteAnimator, textSprite: TextSprite}}, {includeEntity: true}).consume(this.advance);
    }

    private readonly advance = (row: AnimatedTextSpriteRow): typeof Unchanged | undefined => {
        const animator = row.animator, animation = animator.animation;
        if (animation === undefined) return Unchanged;
        const clip = animation.clipNamed(animator.clip);
        if (clip === undefined) throw unknownClipError(entityLabel(this.world, row.entity), animator.clip, TEXT_ANIMATION_NOUN, animation);
        const frame = clip.frames[advanceFrameAnimator(animator, clip, this.updateStepMs)];
        const textSprite = row.textSprite;
        if (textSprite.image === frame) return Unchanged;
        textSprite.image = frame as string[];
        return undefined;
    };

    private readonly throwMissingTextSprite = (row: UntextedAnimatorRow): never => {
        throw missingFrameTargetError(entityLabel(this.world, row.entity), ANIMATOR_NAME, FRAME_TARGET_NAME);
    };
}

export const TEXT_SPRITE_ANIMATION_SYSTEMS: readonly SystemCtor<System>[] = [TextSpriteAnimationSystem];
