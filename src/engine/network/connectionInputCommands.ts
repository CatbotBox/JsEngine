import type {InputCommandReader} from "./inputCommandCodec";
import type {InputCommandLayout} from "./inputCommandLayout";
import {InputCommandStage} from "./inputCommandStage";
import {NO_REPORTED_INPUT_MARGIN_TICKS, NO_REPORTED_INPUT_TICK} from "./networkMessages";

export const INPUT_BUFFER_CAPACITY_TICKS = 64;
export const SERVER_INPUT_MARGIN_SMOOTHING = 0.1;
export const NO_INPUT_TICK = 0;

const EMPTY_SLOT_TICK = -1;
const NO_INPUTS = 0;
const NO_INPUT_BODY = undefined;
const NO_SNAPSHOT_TICK = 0;
const NO_INPUT_SINK = undefined;
const ON_TIME_MARGIN_TICKS = 0;

export class ConnectionInputCommands {
    public readonly stage = new InputCommandStage();
    private readonly slotTicks = new Float64Array(INPUT_BUFFER_CAPACITY_TICKS).fill(EMPTY_SLOT_TICK);
    private readonly slotBodies: (Uint8Array | undefined)[] = new Array<Uint8Array | undefined>(INPUT_BUFFER_CAPACITY_TICKS).fill(NO_INPUT_BODY);
    private _newestInputTick = NO_INPUT_TICK;
    private _ackedSnapshotTick = NO_SNAPSHOT_TICK;
    private _lastMarginTicks = Number.NaN;
    private _smoothedMarginTicks = Number.NaN;
    private _receivedInputCount = NO_INPUTS;
    private _lateInputCount = NO_INPUTS;
    private _earlyInputCount = NO_INPUTS;
    private _reportedInputTick = NO_REPORTED_INPUT_TICK;
    private _reportedMarginTicks = NO_REPORTED_INPUT_MARGIN_TICKS;

    public get newestInputTick(): number {
        return this._newestInputTick;
    }

    public get ackedSnapshotTick(): number {
        return this._ackedSnapshotTick;
    }

    public get appliedInputTick(): number {
        return this.stage.tick;
    }

    public get appliedViewTick(): number {
        return this.stage.viewTick;
    }

    public get lastMarginTicks(): number {
        return this._lastMarginTicks;
    }

    public get smoothedMarginTicks(): number {
        return this._smoothedMarginTicks;
    }

    public get receivedInputCount(): number {
        return this._receivedInputCount;
    }

    public get lateInputCount(): number {
        return this._lateInputCount;
    }

    public get earlyInputCount(): number {
        return this._earlyInputCount;
    }

    public get reportedInputTick(): number {
        return this._reportedInputTick;
    }

    public get reportedMarginTicks(): number {
        return this._reportedMarginTicks;
    }

    public receive(body: Uint8Array, serverTick: number, reader: InputCommandReader, layout: InputCommandLayout): void {
        reader.read(body, layout, NO_INPUT_SINK);
        const tick = reader.tick, marginTicks = tick - serverTick;
        this._receivedInputCount++;
        this._newestInputTick = tick;
        this._ackedSnapshotTick = reader.ackedSnapshotTick;
        this.recordMargin(tick, marginTicks);
        if (marginTicks < ON_TIME_MARGIN_TICKS) {
            this._lateInputCount++;
            return;
        }
        if (marginTicks >= INPUT_BUFFER_CAPACITY_TICKS) {
            this._earlyInputCount++;
            return;
        }
        const slot = tick % INPUT_BUFFER_CAPACITY_TICKS;
        this.slotTicks[slot] = tick;
        this.slotBodies[slot] = body;
    }

    public stageTick(serverTick: number, reader: InputCommandReader, layout: InputCommandLayout): void {
        const slot = serverTick % INPUT_BUFFER_CAPACITY_TICKS;
        if (this.slotTicks[slot] !== serverTick) return;
        const body = this.slotBodies[slot]!;
        this.slotTicks[slot] = EMPTY_SLOT_TICK;
        this.slotBodies[slot] = NO_INPUT_BODY;
        this.stage.stage(reader, body, layout);
    }

    public clearReport(): void {
        this._reportedInputTick = NO_REPORTED_INPUT_TICK;
        this._reportedMarginTicks = NO_REPORTED_INPUT_MARGIN_TICKS;
    }

    private recordMargin(tick: number, marginTicks: number): void {
        this._lastMarginTicks = marginTicks;
        const smoothed = this._smoothedMarginTicks;
        this._smoothedMarginTicks = Number.isNaN(smoothed) ? marginTicks : smoothed + SERVER_INPUT_MARGIN_SMOOTHING * (marginTicks - smoothed);
        if (this._reportedInputTick !== NO_REPORTED_INPUT_TICK && marginTicks >= this._reportedMarginTicks) return;
        this._reportedInputTick = tick;
        this._reportedMarginTicks = marginTicks;
    }
}
