import {Component} from "../core/component";
import type {Entity} from "../core/entity";
import type {EntityWriteOptions} from "../core/entityWriteOptions";
import {Vec} from "../math/types/vec";
import type {ReadonlyVec} from "../math/types/vec";
import type {EaseCurve} from "./easeCurve";
import {Ease} from "./easing";
import {LoopMode} from "./loopMode";
import type {TweenCurveComponentCtor} from "./tweenCurveComponent";
import {TweenEnd} from "./tweenEnd";

export const DEFAULT_TWEEN_DURATION_MS = 1000;

export abstract class TweenComponent extends Component {
    public fromCurrent = true;
    public durationMs = DEFAULT_TWEEN_DURATION_MS;
    public delayMs = 0;
    public ease = Ease.Linear;
    public loop = LoopMode.Once;
    public speed = 1;
    public onComplete = TweenEnd.RemoveComponent;
    public elapsedMs = 0;
    public finished = false;
}

export interface TweenOptions {
    readonly ease?: Ease;
    readonly curve?: EaseCurve;
    readonly delayMs?: number;
    readonly loop?: LoopMode;
    readonly speed?: number;
    readonly onComplete?: TweenEnd;
}

export interface TweenStartOptions<V> extends TweenOptions {
    readonly from?: V;
}

export interface VectorTween<N extends number> extends TweenComponent {
    readonly from: Vec<N>;
    readonly to: Vec<N>;
}

export function applyTweenOptions(tween: TweenComponent, options: TweenOptions): void {
    if (options.ease !== undefined) tween.ease = options.ease;
    if (options.curve !== undefined) tween.ease = Ease.Curve;
    if (options.delayMs !== undefined) tween.delayMs = options.delayMs;
    if (options.loop !== undefined) tween.loop = options.loop;
    if (options.speed !== undefined) tween.speed = options.speed;
    if (options.onComplete !== undefined) tween.onComplete = options.onComplete;
}

export function addOrReplaceComponent<T extends Component>(writer: EntityWriteOptions, entity: Entity, component: T): void {
    writer.addComponent(entity, component);
    writer.setComponent(entity, component);
}

export interface ScalarTween extends TweenComponent {
    from: number;
    to: number;
}

function writeTweenCurve(writer: EntityWriteOptions, entity: Entity, curveType: TweenCurveComponentCtor, curve: EaseCurve | undefined): void {
    if (curve === undefined) writer.removeComponent(entity, curveType);
    else addOrReplaceComponent(writer, entity, new curveType(curve));
}

export function startTween<T extends TweenComponent, V>(writer: EntityWriteOptions, entity: Entity, tween: T, curveType: TweenCurveComponentCtor, durationMs: number, options: TweenStartOptions<V>, assignFrom: (tween: T, from: V) => void): T {
    if (options.ease === Ease.Curve && options.curve === undefined) {
        throw new Error("Tween start: ease is Ease.Curve but no curve was given; pass the EaseCurve as the curve option");
    }
    tween.durationMs = durationMs;
    applyTweenOptions(tween, options);
    if (options.from !== undefined) {
        tween.fromCurrent = false;
        assignFrom(tween, options.from);
    }
    addOrReplaceComponent(writer, entity, tween);
    writeTweenCurve(writer, entity, curveType, options.curve);
    return tween;
}

function copyVectorFrom<N extends number>(tween: VectorTween<N>, from: ReadonlyVec<N>): void {
    Vec.copy(tween.from, from);
}

function assignScalarFrom(tween: ScalarTween, from: number): void {
    tween.from = from;
}

export function startVectorTween<N extends number, T extends VectorTween<N>>(writer: EntityWriteOptions, entity: Entity, tween: T, curveType: TweenCurveComponentCtor, to: ReadonlyVec<N>, durationMs: number, options: TweenStartOptions<ReadonlyVec<N>>): T {
    Vec.copy(tween.to, to);
    return startTween<T, ReadonlyVec<N>>(writer, entity, tween, curveType, durationMs, options, copyVectorFrom);
}

export function startScalarTween<T extends ScalarTween>(writer: EntityWriteOptions, entity: Entity, tween: T, curveType: TweenCurveComponentCtor, to: number, durationMs: number, options: TweenStartOptions<number>): T {
    tween.to = to;
    return startTween<T, number>(writer, entity, tween, curveType, durationMs, options, assignScalarFrom);
}
