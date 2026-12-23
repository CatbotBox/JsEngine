import {BeforeTranslationSystemGroup} from "../core/beforeTranslationSystemGroup";
import type {Component} from "../core/component";
import {Unchanged} from "../core/entityQueryStream";
import type {ColumnSpan} from "../core/entityQueryStream";
import type {System, SystemCtor} from "../core/system";
import {LifetimeSystem} from "../motion/lifetimeSystem";
import type {TweenComponent} from "./tweenComponent";
import {TweenSystem} from "./tweenSystem";
import type {TweenStream} from "./tweenSystem";

export type TransformTweenSpan = ColumnSpan<"tween" | "target" | "curve">;

export abstract class TransformTweenSystem<Tween extends TweenComponent, Target extends Component> extends TweenSystem<Tween, Target> {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [LifetimeSystem];
    }

    protected abstract advanceSpan(span: TransformTweenSpan): boolean;

    protected override advanceTweens(stream: TweenStream<Tween, Target>): void {
        stream.consumeSpans(this.advance);
    }

    private readonly advance = (span: TransformTweenSpan): typeof Unchanged | undefined => this.advanceSpan(span) ? undefined : Unchanged;
}
