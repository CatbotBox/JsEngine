import {createHash} from "crypto";
import type {World} from "../../src/engine/core";
import type {RenderPassCtor} from "../../src/engine/rendering/renderPasses";
import {MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {installCellsBackend} from "../../src/backends/cells";
import {installGpuBackend} from "../../src/backends/gpu/gpuBackend";
import {GpuCanvasPixelPresenter} from "../../src/backends/gpu/gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "../../src/backends/gpu/gpuDeviceResource";
import {GpuFrame} from "../../src/backends/gpu/gpuFrame";
import {installPixelsBackend} from "../../src/backends/pixels";
import type {PixelFrame, PixelPresenter} from "../../src/backends/pixels";
import {AnsiCellPresenter} from "../../src/hosts/terminal";
import {UncheckedCanvas, UncheckedGpuDevice} from "./uncheckedGpuDevice";

export type BenchBackend = "gpu" | "pixels" | "cells";

export const ALL_BACKENDS: readonly BenchBackend[] = ["gpu", "pixels", "cells"];

const CELL_SIZE = {columns: 160, rows: 45};
const PIXEL_SIZE = {widthPx: 1280, heightPx: 720};
const CANVAS_FORMAT: GPUTextureFormat = "bgra8unorm";
const HASH_LENGTH = 10;
const NO_FRAME = "no frame";

export interface BenchOutput {
    endFrame(): void;
    lastFrameText(): string;
}

function shortHash(data: Uint8Array | string): string {
    return createHash("sha1").update(data).digest("hex").slice(0, HASH_LENGTH);
}

class LastFramePresenter implements PixelPresenter {
    public frame: PixelFrame | undefined;

    public size() {
        return PIXEL_SIZE;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: PixelFrame): void {
        this.frame = frame;
    }
}

function installCells(world: World, passes: readonly RenderPassCtor[]): BenchOutput {
    const terminal = new MemoryTerminal(CELL_SIZE);
    let last = NO_FRAME;
    installCellsBackend(world, new AnsiCellPresenter(terminal), passes);
    return {
        endFrame: () => {
            last = terminal.text();
            terminal.clear();
        },
        lastFrameText: () => shortHash(last),
    };
}

function installPixels(world: World, passes: readonly RenderPassCtor[]): BenchOutput {
    const presenter = new LastFramePresenter();
    installPixelsBackend(world, presenter, passes);
    return {
        endFrame: () => undefined,
        lastFrameText: () => {
            const rgba = presenter.frame?.rgba;
            return rgba === undefined ? NO_FRAME : shortHash(new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength));
        },
    };
}

function installGpu(world: World, passes: readonly RenderPassCtor[]): BenchOutput {
    const device = new UncheckedGpuDevice(), canvas = new UncheckedCanvas();
    const gpu = new GpuDeviceResource(device, new GpuFrame(device, canvas, canvas, CANVAS_FORMAT));
    installGpuBackend(world, gpu, new GpuCanvasPixelPresenter(new LastFramePresenter(), gpu, () => undefined), passes);
    let drawsBefore = 0, bytesBefore = 0, last = NO_FRAME;
    return {
        endFrame: () => {
            const {draws, writtenBytes} = device.work;
            last = `${draws - drawsBefore} draws, ${writtenBytes - bytesBefore} bytes`;
            drawsBefore = draws;
            bytesBefore = writtenBytes;
        },
        lastFrameText: () => last,
    };
}

export function installBenchBackend(world: World, backend: BenchBackend, passes: readonly RenderPassCtor[]): BenchOutput {
    if (backend === "cells") return installCells(world, passes);
    return backend === "pixels" ? installPixels(world, passes) : installGpu(world, passes);
}
