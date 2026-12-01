import {sizeActionInput} from "./actionInput";
import type {ActionInput, ReadonlyActionInput} from "./actionInput";
import {INPUT_HISTORY_CAPACITY_TICKS} from "./clientInputCommands";
import {replicatedComponentDiffers} from "./replicatedFieldCodec";
import type {ReplicationLayout} from "./replicationLayout";

export const PREDICTION_HISTORY_CAPACITY_TICKS = INPUT_HISTORY_CAPACITY_TICKS;

const EMPTY_SLOT_TICK = -1;
const NOT_CARRIED = 0;
const NOT_RECORDED = 0;
const RECORDED = 1;
const NO_ACTIONS = 0;
const NO_SLOTS = 0;
const NO_UNITS = 0;
const FIRST_SLOT = 0;
const ONE_SLOT = 1;

export class GhostPrediction {
    public isReady = false;
    public hasCapturedPosition = false;
    public capturedXUnits = NO_UNITS;
    public capturedYUnits = NO_UNITS;
    public capturedZUnits = NO_UNITS;
    private _hasHistory = false;
    private liveHeld = new Uint8Array(NO_ACTIONS);
    private liveValues = new Uint8Array(NO_ACTIONS);
    private liveInputSlots = new Float64Array(NO_SLOTS);
    private readonly ticks = new Float64Array(PREDICTION_HISTORY_CAPACITY_TICKS).fill(EMPTY_SLOT_TICK);
    private readonly states: Float64Array[] = [];
    private readonly recorded: Uint8Array;
    private recording: Float64Array;

    public constructor(public readonly layout: ReplicationLayout) {
        const slotCount = layout.slotCount;
        const buffer = new Float64Array(PREDICTION_HISTORY_CAPACITY_TICKS * slotCount);
        for (let slot = FIRST_SLOT; slot < PREDICTION_HISTORY_CAPACITY_TICKS; slot++) this.states.push(buffer.subarray(slot * slotCount, (slot + ONE_SLOT) * slotCount));
        this.recorded = new Uint8Array(layout.components.length);
        this.recording = this.states[FIRST_SLOT];
    }

    public get hasHistory(): boolean {
        return this._hasHistory;
    }

    public get recordingState(): Float64Array {
        return this.recording;
    }

    public stateAt(tick: number): Float64Array | undefined {
        const slot = tick % PREDICTION_HISTORY_CAPACITY_TICKS;
        return this.ticks[slot] === tick ? this.states[slot] : undefined;
    }

    public beginRecording(tick: number): void {
        const slot = tick % PREDICTION_HISTORY_CAPACITY_TICKS;
        this.ticks[slot] = tick;
        this.recording = this.states[slot];
        this._hasHistory = true;
    }

    public markRecorded(componentIndex: number): void {
        this.recorded[componentIndex] = RECORDED;
    }

    public differsFrom(state: Float64Array, serverWire: Float64Array, carried: Uint8Array): boolean {
        const components = this.layout.components, recorded = this.recorded;
        for (let c = 0; c < components.length; c++) {
            if (carried[c] === NOT_CARRIED || recorded[c] === NOT_RECORDED) continue;
            if (replicatedComponentDiffers(components[c], state, serverWire)) return true;
        }
        return false;
    }

    public capturePosition(xUnits: number, yUnits: number, zUnits: number): void {
        this.capturedXUnits = xUnits;
        this.capturedYUnits = yUnits;
        this.capturedZUnits = zUnits;
        this.hasCapturedPosition = true;
    }

    public saveLiveActionInput(input: ReadonlyActionInput): void {
        const count = input.held.length;
        if (this.liveHeld.length !== count) {
            this.liveHeld = new Uint8Array(count);
            this.liveValues = new Uint8Array(count);
        }
        this.liveHeld.set(input.held);
        this.liveValues.set(input.values);
    }

    public restoreLiveActionInput(input: ActionInput): boolean {
        const held = this.liveHeld, values = this.liveValues;
        let changed = input.held.length !== held.length;
        sizeActionInput(input, held.length);
        for (let i = 0; i < held.length; i++) {
            if (input.held[i] === held[i] && input.values[i] === values[i]) continue;
            input.held[i] = held[i];
            input.values[i] = values[i];
            changed = true;
        }
        return changed;
    }

    public liveInputSlotsOf(slotCount: number): Float64Array {
        if (this.liveInputSlots.length < slotCount) this.liveInputSlots = new Float64Array(slotCount);
        return this.liveInputSlots;
    }
}
