import {ComponentType} from "../core/componentType";
import {GhostTeleport} from "./ghostTeleport";
import type {ReplicationLayout} from "./replicationLayout";

export const GHOST_SAMPLE_CAPACITY = 16;
export const NO_TELEPORT_COMPONENT = -1;

export interface SampleBracket {
    olderSample: number;
    newerSample: number;
    blend: number;
}

const ABSENT = -1;
const NO_BLEND = 0;
const NO_SAMPLE = -1;
const LAST = 1;
const SECOND_TO_LAST = 2;
const TELEPORT_COUNT_SLOT = 0;

export function teleportComponentIndexOf(layout: ReplicationLayout): number {
    return layout.componentOf(ComponentType.of(GhostTeleport))?.index ?? NO_TELEPORT_COMPONENT;
}

export function teleportedBetweenSamples(samples: GhostSamples, teleportComponentIndex: number, bracket: SampleBracket): boolean {
    if (teleportComponentIndex === NO_TELEPORT_COMPONENT || !samples.carries(teleportComponentIndex)) return false;
    const slot = samples.componentOffset(teleportComponentIndex) + TELEPORT_COUNT_SLOT, slots = samples.slots;
    return slots[samples.sampleStart(bracket.olderSample) + slot] !== slots[samples.sampleStart(bracket.newerSample) + slot];
}

export class GhostSamples {
    public readonly ticks = new Float64Array(GHOST_SAMPLE_CAPACITY);
    private _slots = new Float64Array(0);
    private componentOffsets: Int32Array;
    private stride = 0;
    private first = 0;
    private _count = 0;

    public constructor(layoutComponentCount: number) {
        this.componentOffsets = new Int32Array(layoutComponentCount).fill(ABSENT);
    }

    public get count(): number {
        return this._count;
    }

    public get slots(): Float64Array {
        return this._slots;
    }

    public get slotsPerSample(): number {
        return this.stride;
    }

    public carries(componentIndex: number): boolean {
        return componentIndex < this.componentOffsets.length && this.componentOffsets[componentIndex] !== ABSENT;
    }

    public componentOffset(componentIndex: number): number {
        return this.componentOffsets[componentIndex];
    }

    public sampleStart(sample: number): number {
        return sample * this.stride;
    }

    public sampleAt(age: number): number {
        return (this.first + this._count - 1 - age) % GHOST_SAMPLE_CAPACITY;
    }

    public append(tick: number, layout: ReplicationLayout, values: Float64Array, valueOffsets: Int32Array, receivedStates: Float64Array, state: number): void {
        this.carryNewComponents(layout, values, valueOffsets, receivedStates, state);
        const previous = this._count === 0 ? NO_SAMPLE : this.physicalSample(this._count - LAST);
        const sample = this.claimSample(tick);
        const components = layout.components, offsets = this.componentOffsets, slots = this._slots;
        const start = sample * this.stride;
        for (let c = 0; c < components.length; c++) {
            const offset = offsets[c];
            if (offset === ABSENT) continue;
            const received = receivedStates[c] === state;
            const source = received ? values : slots;
            const sourceStart = received ? valueOffsets[c] : previous * this.stride + offset;
            const slotCount = components[c].slotCount;
            for (let i = 0; i < slotCount; i++) slots[start + offset + i] = source[sourceStart + i];
        }
    }

    public bracket(clockTick: number, out: SampleBracket): void {
        const ticks = this.ticks;
        let newer = this.physicalSample(this._count - LAST);
        out.blend = NO_BLEND;
        if (clockTick >= ticks[newer]) {
            out.olderSample = out.newerSample = newer;
            return;
        }
        for (let logical = this._count - SECOND_TO_LAST; logical >= 0; logical--) {
            const older = this.physicalSample(logical);
            if (ticks[older] <= clockTick) {
                out.olderSample = older;
                out.newerSample = newer;
                out.blend = (clockTick - ticks[older]) / (ticks[newer] - ticks[older]);
                return;
            }
            newer = older;
        }
        out.olderSample = out.newerSample = newer;
    }

    private physicalSample(logical: number): number {
        return (this.first + logical) % GHOST_SAMPLE_CAPACITY;
    }

    private claimSample(tick: number): number {
        if (this._count === GHOST_SAMPLE_CAPACITY) {
            this.first = (this.first + 1) % GHOST_SAMPLE_CAPACITY;
            this._count--;
        }
        const sample = this.physicalSample(this._count);
        this._count++;
        this.ticks[sample] = tick;
        return sample;
    }

    private carryNewComponents(layout: ReplicationLayout, values: Float64Array, valueOffsets: Int32Array, receivedStates: Float64Array, state: number): void {
        const components = layout.components;
        let addedSlots = 0;
        for (let c = 0; c < components.length; c++) {
            if (receivedStates[c] === state && !this.carries(c)) addedSlots += components[c].slotCount;
        }
        if (addedSlots === 0) return;
        const oldStride = this.stride, oldSlots = this._slots;
        const stride = oldStride + addedSlots;
        const slots = new Float64Array(GHOST_SAMPLE_CAPACITY * stride);
        for (let sample = 0; sample < GHOST_SAMPLE_CAPACITY; sample++) {
            for (let i = 0; i < oldStride; i++) slots[sample * stride + i] = oldSlots[sample * oldStride + i];
        }
        if (this.componentOffsets.length < components.length) {
            const offsets = new Int32Array(components.length).fill(ABSENT);
            offsets.set(this.componentOffsets);
            this.componentOffsets = offsets;
        }
        let offset = oldStride;
        for (let c = 0; c < components.length; c++) {
            if (receivedStates[c] !== state || this.carries(c)) continue;
            this.componentOffsets[c] = offset;
            const slotCount = components[c].slotCount, valueStart = valueOffsets[c];
            for (let sample = 0; sample < GHOST_SAMPLE_CAPACITY; sample++) {
                for (let i = 0; i < slotCount; i++) slots[sample * stride + offset + i] = values[valueStart + i];
            }
            offset += slotCount;
        }
        this.stride = stride;
        this._slots = slots;
    }
}
