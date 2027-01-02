import {Resource} from "../core/resource";
import {FIRST_INPUT_TICK, NO_VIEW_TICK} from "./inputCommandCodec";
import {NO_NETWORK_CONNECTION_ID, NO_NETWORK_SESSION} from "./networkConnection";
import {NO_REPORTED_INPUT_TICK} from "./networkMessages";

export const TARGET_INPUT_MARGIN_TICKS = 2;
export const INPUT_MARGIN_DEADBAND_TICKS = 1;
export const CLIENT_INPUT_MARGIN_SMOOTHING = 0.2;
export const SEND_PIPELINE_TICKS = 2;
export const INPUT_HISTORY_CAPACITY_TICKS = 64;
export const NO_PREDICTED_TICK = 0;
export const HOLD_TICKS_ADVANCED = 0;
export const NORMAL_TICKS_ADVANCED = 1;
export const CATCH_UP_TICKS_ADVANCED = 2;
export const OLDEST_SENT_INPUT_TICKS_BEHIND = INPUT_HISTORY_CAPACITY_TICKS - 1;

const EMPTY_SLOT_TICK = -1;
const NO_SENT_BODY = undefined;
const NO_INPUTS = 0;
const NO_ADJUSTMENT_TICKS = 0;
const NO_ROUND_TRIP_MS = 0;

export function predictedTickLeadTicks(roundTripMs: number, tickDeltaMs: number): number {
    const knownRoundTripMs = Number.isFinite(roundTripMs) ? roundTripMs : NO_ROUND_TRIP_MS;
    return Math.ceil(knownRoundTripMs / tickDeltaMs) + SEND_PIPELINE_TICKS + TARGET_INPUT_MARGIN_TICKS;
}

export class ClientInputCommands extends Resource {
    private _connectionId = NO_NETWORK_CONNECTION_ID;
    private _session = NO_NETWORK_SESSION;
    private _predictedTick = NO_PREDICTED_TICK;
    private _ticksAdvanced = HOLD_TICKS_ADVANCED;
    private _marginTicks = Number.NaN;
    private _leadAdjustmentTicks = NO_ADJUSTMENT_TICKS;
    private _lateInputCount = NO_INPUTS;
    private _lastSentInputTick = NO_PREDICTED_TICK;
    private viewTickReadTick = NO_PREDICTED_TICK;
    private readonly slotTicks = new Float64Array(INPUT_HISTORY_CAPACITY_TICKS).fill(EMPTY_SLOT_TICK);
    private readonly slotAdjustments = new Float64Array(INPUT_HISTORY_CAPACITY_TICKS);
    private readonly slotViewTicks = new Float64Array(INPUT_HISTORY_CAPACITY_TICKS);
    private readonly slotLengths = new Int32Array(INPUT_HISTORY_CAPACITY_TICKS);
    private readonly slotBodies: (Uint8Array | undefined)[] = new Array<Uint8Array | undefined>(INPUT_HISTORY_CAPACITY_TICKS).fill(NO_SENT_BODY);

    public get connectionId(): number {
        return this._connectionId;
    }

    public get session(): number {
        return this._session;
    }

    public get hasPredictedTick(): boolean {
        return this._predictedTick !== NO_PREDICTED_TICK;
    }

    public get predictedTick(): number {
        return this._predictedTick;
    }

    public get predictedTicksAdvanced(): number {
        return this._ticksAdvanced;
    }

    public get inputMarginTicks(): number {
        return this._marginTicks;
    }

    public get leadAdjustmentTicks(): number {
        return this._leadAdjustmentTicks;
    }

    public get lateInputCount(): number {
        return this._lateInputCount;
    }

    public get lastSentInputTick(): number {
        return this._lastSentInputTick;
    }

    public get isSendDue(): boolean {
        return this._predictedTick !== NO_PREDICTED_TICK && this._predictedTick !== this._lastSentInputTick;
    }

    public sentInputCommandAt(tick: number): Uint8Array | undefined {
        const slot = tick % INPUT_HISTORY_CAPACITY_TICKS;
        if (this.slotTicks[slot] !== tick) return undefined;
        return this.slotBodies[slot]!.subarray(0, this.slotLengths[slot]);
    }

    public sentInputTickAtOrBefore(tick: number): number {
        const oldest = Math.max(tick - OLDEST_SENT_INPUT_TICKS_BEHIND, FIRST_INPUT_TICK);
        for (let candidate = tick; candidate >= oldest; candidate--) {
            if (this.slotTicks[candidate % INPUT_HISTORY_CAPACITY_TICKS] === candidate) return candidate;
        }
        return NO_PREDICTED_TICK;
    }

    public sentViewTickAt(tick: number): number {
        const slot = tick % INPUT_HISTORY_CAPACITY_TICKS;
        return this.slotTicks[slot] === tick ? this.slotViewTicks[slot] : NO_VIEW_TICK;
    }

    public markViewTickRead(tick: number): void {
        this.viewTickReadTick = tick;
    }

    public wasViewTickReadAt(tick: number): boolean {
        return tick !== NO_PREDICTED_TICK && this.viewTickReadTick === tick;
    }

    public reset(connectionId: number, session: number = NO_NETWORK_SESSION): void {
        this._connectionId = connectionId;
        this._session = session;
        this._predictedTick = NO_PREDICTED_TICK;
        this._ticksAdvanced = HOLD_TICKS_ADVANCED;
        this._marginTicks = Number.NaN;
        this._leadAdjustmentTicks = NO_ADJUSTMENT_TICKS;
        this._lateInputCount = NO_INPUTS;
        this._lastSentInputTick = NO_PREDICTED_TICK;
        this.viewTickReadTick = NO_PREDICTED_TICK;
        this.slotTicks.fill(EMPTY_SLOT_TICK);
    }

    public receiveReport(reportedInputTick: number, inputMarginTicks: number, lateInputCount: number): void {
        this._lateInputCount = lateInputCount;
        if (reportedInputTick === NO_REPORTED_INPUT_TICK) return;
        const slot = reportedInputTick % INPUT_HISTORY_CAPACITY_TICKS;
        if (this.slotTicks[slot] !== reportedInputTick) return;
        const correctedTicks = inputMarginTicks + this._leadAdjustmentTicks - this.slotAdjustments[slot];
        const smoothed = this._marginTicks;
        this._marginTicks = Number.isNaN(smoothed) ? correctedTicks : smoothed + CLIENT_INPUT_MARGIN_SMOOTHING * (correctedTicks - smoothed);
    }

    public recordSent(tick: number, body: Uint8Array, viewTick: number): void {
        const slot = tick % INPUT_HISTORY_CAPACITY_TICKS;
        let stored = this.slotBodies[slot];
        if (stored === undefined || stored.length < body.length) {
            stored = new Uint8Array(body.length);
            this.slotBodies[slot] = stored;
        }
        stored.set(body);
        this.slotLengths[slot] = body.length;
        this.slotTicks[slot] = tick;
        this.slotAdjustments[slot] = this._leadAdjustmentTicks;
        this.slotViewTicks[slot] = viewTick;
        this._lastSentInputTick = tick;
    }

    public advance(newestServerTick: number, roundTripMs: number, tickDeltaMs: number): void {
        const predictedTick = this._predictedTick;
        if (predictedTick === NO_PREDICTED_TICK || predictedTick <= newestServerTick) {
            const startTick = newestServerTick + predictedTickLeadTicks(roundTripMs, tickDeltaMs);
            this._ticksAdvanced = predictedTick === NO_PREDICTED_TICK ? HOLD_TICKS_ADVANCED : startTick - predictedTick;
            this._predictedTick = startTick;
            this._marginTicks = Number.NaN;
            return;
        }
        const marginTicks = this._marginTicks;
        let advanced = NORMAL_TICKS_ADVANCED;
        if (marginTicks > TARGET_INPUT_MARGIN_TICKS + INPUT_MARGIN_DEADBAND_TICKS) advanced = HOLD_TICKS_ADVANCED;
        else if (marginTicks < TARGET_INPUT_MARGIN_TICKS - INPUT_MARGIN_DEADBAND_TICKS) advanced = CATCH_UP_TICKS_ADVANCED;
        const adjustmentTicks = advanced - NORMAL_TICKS_ADVANCED;
        this._leadAdjustmentTicks += adjustmentTicks;
        this._marginTicks = marginTicks + adjustmentTicks;
        this._predictedTick = predictedTick + advanced;
        this._ticksAdvanced = advanced;
    }
}
