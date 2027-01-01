import type {Entity} from "../core/entity";
import type {World} from "../core/world";
import type {InputAction} from "../input/input";
import {asFloat32Array} from "../math/types/vec";
import type {ReadonlyVec} from "../math/types/vec";
import {mulberry32Fraction, mulberry32StateAfter} from "../math/randomSource";
import {actionInputAxis, actionInputHeld, actionInputValue} from "../network/actionInput";
import type {ReadonlyActionInput} from "../network/actionInput";
import {NetworkId, NO_NETWORK_ID} from "../network/networkId";

const NO_ACTION_VALUE = 0;
const INCLUSIVE_COUNT_EXTRA = 1;
const TICK_MULTIPLIER = 0x85EBCA77;
const IDENTITY_MULTIPLIER = 0x9E3779B1;
const KEY_MULTIPLIER = 0xC2B2AE3D;

export function actionHeldOf(inputOrNone: ReadonlyActionInput | undefined, action: InputAction): boolean {
    return inputOrNone !== undefined && actionInputHeld(inputOrNone, action);
}

export function actionValueOf(inputOrNone: ReadonlyActionInput | undefined, action: InputAction): number {
    return inputOrNone === undefined ? NO_ACTION_VALUE : actionInputValue(inputOrNone, action);
}

export function actionAxisOf(inputOrNone: ReadonlyActionInput | undefined, positive: InputAction, negative: InputAction): number {
    return inputOrNone === undefined ? NO_ACTION_VALUE : actionInputAxis(inputOrNone, positive, negative);
}

export function randomNumberIn(fraction: number, min: number, max: number): number {
    return min + (max - min) * fraction;
}

export function randomIntegerIn(fraction: number, min: number, max: number): number {
    const low = Math.min(min, max), high = Math.max(min, max);
    return low + Math.floor(fraction * (high - low + INCLUSIVE_COUNT_EXTRA));
}

function networkIdentityOf(world: World, entity: Entity): number {
    const id = world.entityManager.getComponent<NetworkId>(entity, NetworkId)?.id ?? NO_NETWORK_ID;
    return id === NO_NETWORK_ID ? entity : id;
}

export function predictedRandomFraction(tick: number, world: World, entity: Entity, key: number): number {
    const seed = Math.imul(tick, TICK_MULTIPLIER) ^ Math.imul(networkIdentityOf(world, entity), IDENTITY_MULTIPLIER) ^ Math.imul(key, KEY_MULTIPLIER);
    return mulberry32Fraction(mulberry32StateAfter(seed));
}

export class ValueChange {
    private seen: unknown = undefined;
    private hasSeen = false;

    public sees(value: unknown): boolean {
        if (this.hasSeen && Object.is(value, this.seen)) return false;
        this.hasSeen = true;
        this.seen = value;
        return true;
    }
}

export class VecChange {
    private seen: Float32Array | undefined;

    public sees<N extends number>(value: ReadonlyVec<N>): boolean {
        const axes = asFloat32Array(value), seen = this.seen;
        if (seen !== undefined && axes.every((axis, index) => Object.is(axis, seen[index]))) return false;
        this.seen = axes.slice();
        return true;
    }
}
