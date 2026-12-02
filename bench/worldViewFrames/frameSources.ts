import {cellFrameBuffers, copyCellFrame} from "../../src/backends/cells/cellFrame";
import type {CellFrame} from "../../src/backends/cells/cellFrame";
import {pixelFrameBuffers} from "../../src/backends/pixels/pixelFrame";
import type {PixelFrame} from "../../src/backends/pixels/pixelFrame";
import {PixelFrameBufferPool} from "../../src/hosts/web/pixelFrameBufferPool";
import {CellFrameSource} from "./cellFrames";
import {GpuFrameSource} from "./gpuFrameSource";
import {cellGridOf, MAX_BITMAP_FRAMES_IN_FLIGHT, MAX_BUFFER_FRAMES_IN_FLIGHT} from "./phases";
import type {Phase} from "./phases";
import {PixelFrameSource} from "./pixelFrames";
import type {SentFrame} from "./protocol";

export interface OutgoingFrame {
    readonly sent: SentFrame;
    readonly transfer: Transferable[];
}

export interface FrameSource {
    readonly maxFramesInFlight: number;
    render(frameIndex: number): void;
    outgoing(): OutgoingFrame;
    give(returnedBuffer: ArrayBuffer): void;
}

function pixelSource(phase: Phase): FrameSource {
    const source = new PixelFrameSource(phase.size);
    const pool = new PixelFrameBufferPool(MAX_BUFFER_FRAMES_IN_FLIGHT);
    let frame: PixelFrame | undefined;
    return {
        maxFramesInFlight: MAX_BUFFER_FRAMES_IN_FLIGHT,
        render: frameIndex => {
            frame = source.next(frameIndex);
        },
        outgoing: () => {
            if (phase.delivery === "copy") return {sent: {backend: "pixels", frame: frame!}, transfer: []};
            const copy = pool.copy(frame!);
            return {sent: {backend: "pixels", frame: copy}, transfer: pixelFrameBuffers(copy)};
        },
        give: buffer => pool.give(buffer),
    };
}

function cellSource(phase: Phase): FrameSource {
    const source = new CellFrameSource(cellGridOf(phase.size));
    let frame: CellFrame | undefined;
    return {
        maxFramesInFlight: MAX_BUFFER_FRAMES_IN_FLIGHT,
        render: frameIndex => {
            frame = source.next(frameIndex);
        },
        outgoing: () => {
            if (phase.delivery === "copy") return {sent: {backend: "cells", frame: frame!}, transfer: []};
            const copy = copyCellFrame(frame!);
            return {sent: {backend: "cells", frame: copy}, transfer: cellFrameBuffers(copy)};
        },
        give: () => {},
    };
}

async function gpuSource(phase: Phase): Promise<FrameSource> {
    const source = await GpuFrameSource.create(phase.size);
    return {
        maxFramesInFlight: MAX_BITMAP_FRAMES_IN_FLIGHT,
        render: frameIndex => source.render(frameIndex),
        outgoing: () => {
            const bitmap = source.bitmap();
            return {sent: {backend: "gpu", bitmap}, transfer: [bitmap]};
        },
        give: () => {},
    };
}

export async function createFrameSource(phase: Phase): Promise<FrameSource> {
    switch (phase.backend) {
        case "pixels":
            return pixelSource(phase);
        case "cells":
            return cellSource(phase);
        case "gpu":
            return await gpuSource(phase);
    }
}
