import type {World} from "../../engine/core";
import type {HostedWorldFrames, HostedWorldViewSize} from "../../engine/hostedWorlds/hostedWorldFrames";
import {HostedWorldRendering} from "../../engine/hostedWorlds/hostedWorldRendering";
import {redrawOnResize} from "../../engine/hostedWorlds/redrawOnResize";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import type {CellFrame} from "./cellFrame";
import type {CellPresenter, CellPresenterSize} from "./cellPresenter";
import {installCellsBackend} from "./cellsBackend";
import {fittedCellFrame} from "./fittedCellFrame";

const UNSHRUNK = 1;

function childCells({size: {width, height}, leastCells, hidden}: HostedWorldFrames): HostedWorldViewSize {
    if (hidden) return {width, height};
    const shrinking = Math.max(UNSHRUNK, leastCells.width / width, leastCells.height / height);
    return {width: Math.ceil(width * shrinking), height: Math.ceil(height * shrinking)};
}

function hasNoCells({width, height}: HostedWorldViewSize): boolean {
    return width === 0 || height === 0;
}

function releaseNothing(): void {
}

export class HostedCellPresenter implements CellPresenter {
    public constructor(private readonly frames: HostedWorldFrames) {
    }

    public size(): CellPresenterSize {
        const {width, height} = childCells(this.frames);
        return {columns: width, rows: height};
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
        if (hasNoCells(frame)) return;
        const {size, hidden} = this.frames, shown = hidden ? frame : size;
        this.frames.receive({
            frame: fittedCellFrame(frame, shown),
            screenUnit: {x: shown.width / frame.width, y: shown.height / frame.height},
            release: releaseNothing,
        });
    }
}

function installHostedCells(child: World, frames: HostedWorldFrames, passes: readonly RenderPassCtor[]): void {
    installCellsBackend(child, new HostedCellPresenter(frames), passes);
    redrawOnResize(child, frames);
}

export function provideHostedCells(world: World): void {
    world.resources.insert(new HostedWorldRendering("cells", installHostedCells));
}
