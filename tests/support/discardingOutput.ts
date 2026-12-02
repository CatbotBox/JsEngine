import type {PixelPresenter, PixelPresenterSize} from "../../src/backends/pixels";
import {MemoryTerminal} from "../../src/engine/testing/memoryPlatform";
import {AnsiCellPresenter} from "../../src/hosts/terminal";
import type {HashedBackend, HashedOutput} from "./demoFrameHashLaunch";

const CELL_SIZE = {columns: 120, rows: 40};
const PIXEL_SIZE: PixelPresenterSize = {widthPx: 640, heightPx: 384};

class DiscardingPixelPresenter implements PixelPresenter {
    public constructor(private readonly pixelSize: PixelPresenterSize) {
    }

    public size(): PixelPresenterSize {
        return this.pixelSize;
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(): void {
    }
}

export interface DiscardingOutput {
    readonly output: HashedOutput;
    readonly endTick: () => void;
}

export function discardingOutput(backend: HashedBackend): DiscardingOutput {
    if (backend === "cells") {
        const terminal = new MemoryTerminal(CELL_SIZE);
        return {output: {backend, presenter: new AnsiCellPresenter(terminal)}, endTick: () => terminal.clear()};
    }
    return {output: {backend, presenter: new DiscardingPixelPresenter(PIXEL_SIZE)}, endTick: () => undefined};
}
