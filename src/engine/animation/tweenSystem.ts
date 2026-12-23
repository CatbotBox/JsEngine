import type {Component} from "../core/component";
import type {ComponentCtor} from "../core/componentType";
import {commandBufferOf} from "../core/entityCommandBufferSystem";
import type {EntityCommandBuffer} from "../core/entityCommandBuffer";
import type {EntityQuery} from "../core/entityQuery";
import type {EntityQueryStream} from "../core/entityQueryStream";
import type {EntityStreamOptions} from "../core/entityStreamOptions";
import {System} from "../core/system";
import type {TweenKind} from "./tweenClock";
import type {TweenComponent} from "./tweenComponent";
import type {TweenCurveComponent} from "./tweenCurveComponent";

const NO_STEP_MS = 0;
const WITH_ENTITY: EntityStreamOptions<true> = {includeEntity: true};

export type TweenStream<Tween extends TweenComponent, Target extends Component> =
    EntityQueryStream<{}, {tween: ComponentCtor<Tween>, target: ComponentCtor<Target>}, {curve: ComponentCtor<TweenCurveComponent>}, true>;

export abstract class TweenSystem<Tween extends TweenComponent, Target extends Component> extends System {
    private readonly tweens: EntityQuery<[ComponentCtor<Tween>, ComponentCtor<Target>]>;
    protected updateStepMs = NO_STEP_MS;
    protected bufferOrUndefined: EntityCommandBuffer | undefined;

    protected constructor(protected readonly kind: TweenKind<Tween>, private readonly targetType: ComponentCtor<Target>) {
        super();
        this.tweens = this.createEntityQuery([kind.tweenType, targetType]);
    }

    protected override onCreate(): void {
        this.requireAnyForUpdate(this.tweens);
    }

    protected stepMs(): number {
        return this.world.time.deltaTimeMs;
    }

    protected abstract advanceTweens(stream: TweenStream<Tween, Target>): void;

    onUpdate(): void {
        this.updateStepMs = this.stepMs();
        this.bufferOrUndefined = commandBufferOf(this.world);
        this.advanceTweens(this.tweens.stream({write: {tween: this.kind.tweenType, target: this.targetType}, optional: {curve: this.kind.curveType}}, WITH_ENTITY));
    }
}
