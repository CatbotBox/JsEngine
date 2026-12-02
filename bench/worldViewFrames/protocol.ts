import type {CellFrame} from "../../src/backends/cells/cellFrame";
import type {PixelFrame} from "../../src/backends/pixels/pixelFrame";
import type {FrameBackend, FrameSchedule, Phase} from "./phases";
import type {PhaseResult, SenderReport} from "./stats";

export type SentFrame =
    | {readonly backend: "pixels", readonly frame: PixelFrame}
    | {readonly backend: "cells", readonly frame: CellFrame}
    | {readonly backend: "gpu", readonly bitmap: ImageBitmap};

export interface RunRequest {
    readonly type: "run";
    readonly backends: readonly FrameBackend[];
    readonly seconds: number;
    readonly warmupSeconds: number;
    readonly canvas: OffscreenCanvas;
}

export type ReceiverMessage =
    | {readonly type: "phase", readonly result: PhaseResult}
    | {readonly type: "done"}
    | {readonly type: "error", readonly message: string};

export type SenderRequest =
    | {readonly type: "prepare", readonly phase: Phase}
    | {readonly type: "start", readonly schedule: FrameSchedule}
    | {readonly type: "ack", readonly returnedBufferOrUndefined?: ArrayBuffer}
    | {readonly type: "finish"};

export type SenderMessage =
    | {readonly type: "ready"}
    | {readonly type: "frame", readonly sentAtMs: number, readonly sent: SentFrame}
    | {readonly type: "report", readonly report: SenderReport}
    | {readonly type: "error", readonly message: string};

export interface WorkerScope<Outgoing, Incoming> {
    postMessage(message: Outgoing, transfer?: Transferable[]): void;
    addEventListener(type: "message", listener: (event: MessageEvent<Incoming>) => void): void;
}

export function workerScope<Outgoing, Incoming>(): WorkerScope<Outgoing, Incoming> {
    return globalThis as unknown as WorkerScope<Outgoing, Incoming>;
}
