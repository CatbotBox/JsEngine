import type {Entity} from "../core/entity";
import {EntityCommandBufferSystem} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import {Unchanged} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {System} from "../core/system";
import type {SystemCtor} from "../core/system";
import {Sprite} from "../rendering/2d/sprite";
import {advanceTween, easedTweenProgress, endTweenIfComplete} from "./tweenClock";
import {SPRITE_TWEEN_PRIORITY} from "./tweenPriority";
import {lerpOpacity} from "./tweenOpacity";
import {TweenSpriteOpacity} from "./tweenSpriteOpacity";

const NO_STEP_MS = 0;
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};

interface SpriteOpacityTweenRow {
    readonly entity: Entity;
    readonly tween: TweenSpriteOpacity;
    readonly sprite: Sprite;
}

export class TweenSpriteOpacitySystem extends System {
    private readonly tweens = this.createEntityQuery([TweenSpriteOpacity, Sprite]);
    private updateStepMs = NO_STEP_MS;
    private bufferOrUndefined: EntityCommandBuffer | undefined;

    override priority(): number {
        return SPRITE_TWEEN_PRIORITY;
    }

    protected onCreate(): void {
        this.requireAnyForUpdate(this.tweens);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    onUpdate(): void {
        this.updateStepMs = this.stepMs();
        this.bufferOrUndefined = this.world.getOrCreateSystem(EntityCommandBufferSystem).getEntityCommandBuffer();
        this.tweens.stream({write: {tween: TweenSpriteOpacity, sprite: Sprite}}, WITH_ENTITY).consume(this.advance);
    }

    private readonly advance = ({entity, tween, sprite}: SpriteOpacityTweenRow): typeof Unchanged | undefined => {
        if (!advanceTween(tween, this.updateStepMs)) return Unchanged;
        if (tween.fromCurrent) {
            tween.from = sprite.opacity;
            tween.fromCurrent = false;
        }
        sprite.opacity = lerpOpacity(tween.from, tween.to, easedTweenProgress(tween));
        endTweenIfComplete(tween, entity, TweenSpriteOpacity, this.bufferOrUndefined!);
        return undefined;
    };
}

export const TWEEN_SPRITE_OPACITY_SYSTEMS: readonly SystemCtor<System>[] = [TweenSpriteOpacitySystem];
