import type {Component} from "../core/component";
import {ACTION_NOT_HELD, sizeActionInput} from "./actionInput";
import type {ActionInput} from "./actionInput";
import type {InputMapActionOrder} from "./inputMapActionOrder";
import {readReplicatedComponentSlots, writeReplicatedComponentSlots} from "./replicatedComponentSlots";
import type {ReplicatedComponentLayout} from "./replicationLayout";

const NO_ACTIONS = 0;
const NO_VERSION = 0;
const FIRST_SLOT = 0;
const NO_VALUE = 0;

export class StagedActionInput {
    public held = new Uint8Array(NO_ACTIONS);
    public values = new Uint8Array(NO_ACTIONS);
    public actionCount = NO_ACTIONS;
    public version = NO_VERSION;

    public copyFrom(held: Uint8Array, values: Uint8Array, actionCount: number): void {
        if (this.held.length < actionCount) {
            this.held = new Uint8Array(actionCount);
            this.values = new Uint8Array(actionCount);
        }
        for (let i = 0; i < actionCount; i++) {
            this.held[i] = held[i];
            this.values[i] = values[i];
        }
        this.actionCount = actionCount;
    }
}

export class StagedComponentInput {
    public readonly slots: Float64Array;
    public version = NO_VERSION;

    public constructor(slotCount: number) {
        this.slots = new Float64Array(slotCount);
    }

    public copyFrom(slots: Float64Array): void {
        const own = this.slots;
        for (let i = 0; i < own.length; i++) own[i] = slots[i];
    }
}

export function writeStagedActionInput(staged: StagedActionInput, target: ActionInput, order: InputMapActionOrder, handleCount: number): boolean {
    let changed = target.held.length !== handleCount;
    sizeActionInput(target, handleCount);
    const held = target.held, values = target.values, count = Math.min(staged.actionCount, order.count);
    for (let i = 0; i < count; i++) {
        const action = order.handleAt(i);
        if (held[action] === staged.held[i] && values[action] === staged.values[i]) continue;
        held[action] = staged.held[i];
        values[action] = staged.values[i];
        changed = true;
    }
    return changed;
}

export function writeStagedComponentInput(staged: StagedComponentInput, component: ReplicatedComponentLayout, target: Component): void {
    writeReplicatedComponentSlots(component, staged.slots, FIRST_SLOT, target);
}

export function releaseActionInput(target: ActionInput): boolean {
    const wasUsed = target.held.some(held => held !== ACTION_NOT_HELD) || target.values.some(value => value !== NO_VALUE);
    target.held.fill(ACTION_NOT_HELD);
    target.values.fill(NO_VALUE);
    return wasUsed;
}

export function releaseComponentInput(component: ReplicatedComponentLayout, target: Component): void {
    const slots = new Float64Array(component.slotCount);
    readReplicatedComponentSlots(component, new component.schema.ctor(), slots, FIRST_SLOT);
    writeReplicatedComponentSlots(component, slots, FIRST_SLOT, target);
}
