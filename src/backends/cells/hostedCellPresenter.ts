import type {World} from "../../engine/core";
import type {HostedWorldFrames, HostedWorldScreenUnit} from "../../engine/hostedWorlds/hostedWorldFrames";
import {HostedWorldRendering} from "../../engine/hostedWorlds/hostedWorldRendering";
import {copyCellFrame} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";

const CELL_SCREEN_UNIT: HostedWorldScreenUnit = {x: 1, y: 1};

function releaseNothing(): void {
}

export class HostedCellPresenter implements CellPresenter {
    public constructor(private readonly frames: HostedWorldFrames) {
    }

    public size(): CellPresenterSize {
        return {columns: this.frames.size.width, rows: this.frames.size.height};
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

    public present(frame: CellFrame): void {
        this.frames.receive({frame: copyCellFrame(frame), screenUnit: CELL_SCREEN_UNIT, release: releaseNothing});
    }
}

export function provideHostedCells(world: World): void {
    world.resources.insert(new HostedWorldRendering("cells", (child, frames, passes) => installCellsBackend(child, new HostedCellPresenter(frames), passes)));
}
