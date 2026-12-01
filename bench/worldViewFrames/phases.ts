export type FrameBackend = "pixels" | "cells" | "gpu";
export type FrameDelivery = "transfer" | "copy";
export type FrameDraw = "rowCopy" | "uiImage" | "cellWrites" | "textureCopy";

export interface FrameSize {
    readonly widthPx: number;
    readonly heightPx: number;
}

export interface CellGridSize {
    readonly columns: number;
    readonly rows: number;
}

export interface Phase {
    readonly backend: FrameBackend;
    readonly delivery: FrameDelivery;
    readonly draw: FrameDraw;
    readonly size: FrameSize;
}

export interface FrameSchedule {
    readonly startAtMs: number;
    readonly drawOffsetMs: number;
    readonly measureFromMs: number;
    readonly endAtMs: number;
}

export const TARGET_FPS = 60;
export const MS_PER_SECOND = 1000;
export const FRAME_INTERVAL_MS = MS_PER_SECOND / TARGET_FPS;
export const MAX_BUFFER_FRAMES_IN_FLIGHT = 2;
export const MAX_BITMAP_FRAMES_IN_FLIGHT = 1;
export const FRAME_BACKENDS: readonly FrameBackend[] = ["pixels", "cells", "gpu"];

const FULL_HD: FrameSize = {widthPx: 1920, heightPx: 1080};
const HD: FrameSize = {widthPx: 1280, heightPx: 720};
const FRAME_SIZES: readonly FrameSize[] = [FULL_HD, HD];
const CELL_WIDTH_DEVICE_PX = 9;
const CELL_HEIGHT_DEVICE_PX = 18;
const START_DELAY_MS = 200;

type PhaseKind = Omit<Phase, "size">;

const PHASE_KINDS: readonly PhaseKind[] = [
    {backend: "pixels", delivery: "transfer", draw: "rowCopy"},
    {backend: "pixels", delivery: "transfer", draw: "uiImage"},
    {backend: "pixels", delivery: "copy", draw: "rowCopy"},
    {backend: "cells", delivery: "transfer", draw: "cellWrites"},
    {backend: "cells", delivery: "copy", draw: "cellWrites"},
    {backend: "gpu", delivery: "transfer", draw: "textureCopy"},
];

export function benchPhases(backends: readonly FrameBackend[]): Phase[] {
    return FRAME_SIZES.flatMap(size => PHASE_KINDS.filter(kind => backends.includes(kind.backend)).map(kind => ({...kind, size})));
}

export function phaseLabel(phase: Phase): string {
    return `${phase.backend} ${phase.delivery} ${phase.draw} ${phase.size.widthPx}x${phase.size.heightPx}`;
}

export function cellGridOf(size: FrameSize): CellGridSize {
    return {columns: Math.floor(size.widthPx / CELL_WIDTH_DEVICE_PX), rows: Math.floor(size.heightPx / CELL_HEIGHT_DEVICE_PX)};
}

export function wallClockMs(): number {
    return performance.timeOrigin + performance.now();
}

export function scheduleFromNow(warmupSeconds: number, seconds: number): FrameSchedule {
    const startAtMs = wallClockMs() + START_DELAY_MS;
    const measureFromMs = startAtMs + warmupSeconds * MS_PER_SECOND;
    return {startAtMs, drawOffsetMs: FRAME_INTERVAL_MS / 2, measureFromMs, endAtMs: measureFromMs + seconds * MS_PER_SECOND};
}

export function drawSchedule(schedule: FrameSchedule): FrameSchedule {
    const offset = schedule.drawOffsetMs;
    return {...schedule, startAtMs: schedule.startAtMs + offset, measureFromMs: schedule.measureFromMs + offset, endAtMs: schedule.endAtMs + offset};
}

export function expectedFrames(schedule: FrameSchedule): number {
    return Math.round((schedule.endAtMs - schedule.measureFromMs) / FRAME_INTERVAL_MS);
}
