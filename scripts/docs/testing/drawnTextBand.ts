import {installCellsBackend} from "../../../src/backends/cells";
import type {CellFrame, CellPresenter, CellPresenterSize} from "../../../src/backends/cells";
import type {PixelFrame} from "../../../src/backends/pixels";
import {HostedWorldDrawers} from "../../../src/engine/hostedWorlds";
import type {HostedWorldFrames} from "../../../src/engine/hostedWorlds";
import type {WorldPreparation} from "../exampleRun";

const CELL_WIDTH_PX = 8;
const CELL_HEIGHT_PX = 16;
const RGBA_BYTES = 4;

function releaseNothing(): void {
}

class DrawnCells implements CellPresenter {
    public constructor(private readonly frames: HostedWorldFrames) {
    }

    public size(): CellPresenterSize {
        const {size: {width, height}, leastCells, hidden} = this.frames;
        if (hidden) return {columns: 0, rows: 0};
        return {columns: Math.max(leastCells.width, Math.floor(width / CELL_WIDTH_PX)), rows: Math.max(leastCells.height, Math.floor(height / CELL_HEIGHT_PX))};
    }

    public onResize(listener: () => void): () => void {
        return this.frames.onResize(listener);
    }

    public backlogged(): boolean {
        return this.frames.hidden;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present({width, height}: CellFrame): void {
        const {size, hidden} = this.frames;
        if (hidden) return;
        const screenUnit = {x: size.width / width, y: size.height / height}, rgba = new Uint8ClampedArray(size.width * size.height * RGBA_BYTES);
        const frame: PixelFrame = {widthPx: size.width, heightPx: size.height, rgba, pixelsPerScreenUnitX: screenUnit.x, pixelsPerScreenUnitY: screenUnit.y};
        this.frames.receive({frame, screenUnit, release: releaseNothing});
    }
}

export const drawTextOnPixels: WorldPreparation = world => {
    world.resources.insert(new HostedWorldDrawers("pixels", {
        cells: async () => (child, frames, passes) => installCellsBackend(child, new DrawnCells(frames), passes),
    }));
};
