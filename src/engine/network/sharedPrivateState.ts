import type {Component} from "../core/component";
import type {PrivateComponentLayout} from "./privateLayout";
import {plainRecordOf, takeRecordChange, UNCHANGED} from "./privateValues";
import type {PlainValue} from "./privateValues";

type PlainRecord = {[key: string]: PlainValue};

interface KeptChange {
    readonly from: number;
    readonly change: PlainValue;
}

interface SharedState {
    readonly known: PlainRecord;
    readonly changes: KeptChange[];
    version: number;
    lookedAtTick: number;
}

interface Ownership {
    connectionId: number;
    serial: number;
    seenTick: number;
}

export interface PrivateSnapshot {
    readonly version: number;
    readonly whole: PlainValue;
    readonly changesSince: (version: number) => readonly PlainValue[] | undefined;
}

const MOST_KEPT_CHANGES = 30;
const TICKS_BETWEEN_CLEANUPS = 60;
const INDEXES = 256;
const NOT_FOUND = -1;
const ONE_TICK = 1;
const NO_CHANGES: readonly PlainValue[] = [];

function keyOf(ghostId: number, {index}: PrivateComponentLayout): number {
    return ghostId * INDEXES + index;
}

function changesSince({changes, version}: SharedState, known: number): readonly PlainValue[] | undefined {
    if (known === version) return NO_CHANGES;
    const first = changes.findIndex(({from}) => from === known);
    return first === NOT_FOUND ? undefined : changes.slice(first).map(({change}) => change);
}

export class SharedPrivateState {
    private readonly states = new Map<number, SharedState>();
    private readonly ownerships = new Map<number, Ownership>();
    private nextVersion = 1;
    private nextOwnerSerial = -1;

    public snapshotOf(ghostId: number, component: PrivateComponentLayout, instance: Component, tick: number): PrivateSnapshot {
        const {schema} = component, key = keyOf(ghostId, component), record = instance as unknown as Record<string, unknown>;
        let state = this.states.get(key);
        if (state === undefined) this.states.set(key, state = {known: plainRecordOf(schema.fields, record, schema.name), changes: [], version: this.nextVersion++, lookedAtTick: tick});
        if (state.lookedAtTick !== tick) this.update(state, component, record);
        state.lookedAtTick = tick;
        const shared = state;
        return {version: shared.version, whole: shared.known, changesSince: version => changesSince(shared, version)};
    }

    public ownerSerialOf(ghostId: number, component: PrivateComponentLayout, connectionId: number, tick: number): number {
        const key = keyOf(ghostId, component);
        let ownership = this.ownerships.get(key);
        if (ownership === undefined || ownership.connectionId !== connectionId || ownership.seenTick < tick - ONE_TICK) this.ownerships.set(key, ownership = {connectionId, serial: this.nextOwnerSerial--, seenTick: tick});
        ownership.seenTick = tick;
        return ownership.serial;
    }

    public cleanUp(tick: number): void {
        if (tick % TICKS_BETWEEN_CLEANUPS !== 0) return;
        for (const [key, {lookedAtTick}] of this.states) if (tick - lookedAtTick > TICKS_BETWEEN_CLEANUPS) this.states.delete(key);
        for (const [key, {seenTick}] of this.ownerships) if (tick - seenTick > TICKS_BETWEEN_CLEANUPS) this.ownerships.delete(key);
    }

    private update(state: SharedState, {schema}: PrivateComponentLayout, record: Record<string, unknown>): void {
        const change = takeRecordChange(schema.fields, record, state.known, schema.name);
        if (change === UNCHANGED) return;
        state.changes.push({from: state.version, change});
        if (state.changes.length > MOST_KEPT_CHANGES) state.changes.shift();
        state.version = this.nextVersion++;
    }
}
