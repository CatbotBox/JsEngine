import type {World} from "../../../engine/core";
import {context2dOf, HostedCanvasFrames, newOffscreenCanvas} from "../../../engine/hostedWorlds/hostedCanvasFrames";
import type {OffscreenCanvasFactory} from "../../../engine/hostedWorlds/hostedCanvasFrames";
import type {HostedWorldFrames} from "../../../engine/hostedWorlds/hostedWorldFrames";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import {measuredFontBox} from "../../../engine/rendering/text/measuredFontBox";
import type {FontBox} from "../../../engine/rendering/text/measuredFontBox";
import type {CellFrame} from "../cellFrame";
import type {CellPresenter, CellPresenterSize, CellRepaint} from "../cellPresenter";
import {installCellsBackend} from "../cellsBackend";
import {CanvasCellPresenter, DEFAULT_CANVAS_CELL_FONT} from "./canvasCellPresenter";

interface FittedCells extends CellPresenterSize {
    readonly fontScale: number;
}

const UNSCALED_FONT = 1;
const LEAST_CELL_PX = 1;
const LEAST_CELLS = 1;
const NO_CELLS: FittedCells = {columns: 0, rows: 0, fontScale: UNSCALED_FONT};

function largestCellPx(viewPx: number, leastCells: number): number {
    return Math.max(LEAST_CELL_PX, Math.floor(viewPx / leastCells));
}

function cellCount(viewPx: number, fontCellPx: number, fontScale: number, leastCells: number): number {
    const cellPx = Math.max(LEAST_CELL_PX, Math.round(fontCellPx * fontScale));
    return Math.max(LEAST_CELLS, leastCells, Math.floor(viewPx / cellPx));
}

export class HostedCanvasCellPresenter implements CellPresenter {
    private readonly _cells: CanvasCellPresenter<OffscreenCanvas>;
    private readonly _shown: HostedCanvasFrames;
    private readonly _fontBox: FontBox;

    public constructor(private readonly frames: HostedWorldFrames, createCanvas: OffscreenCanvasFactory = newOffscreenCanvas) {
        const canvas = createCanvas(), atlasCanvas = createCanvas(), context = context2dOf(canvas);
        this._cells = new CanvasCellPresenter<OffscreenCanvas>({canvas, context, atlasCanvas, devicePixelRatio: UNSCALED_FONT});
        this._fontBox = measuredFontBox(context, DEFAULT_CANVAS_CELL_FONT.sizeCssPx);
        this._shown = new HostedCanvasFrames(frames, canvas, [atlasCanvas]);
    }

    public size(): CellPresenterSize {
        const {columns, rows} = this.fittedCells();
        return {columns, rows};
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

    public present(frame: CellFrame, repaint: CellRepaint): void {
        const {size: {width, height}, hidden} = this.frames;
        if (hidden) return;
        this._cells.setDevicePixelRatio(this.fittedCells().fontScale);
        this._cells.resize(frame.width, frame.height);
        this._cells.present(frame, repaint);
        this._shown.show({x: width / frame.width, y: height / frame.height});
    }

    private fittedCells(): FittedCells {
        const {size: {width, height}, leastCells, hidden} = this.frames;
        if (hidden) return NO_CELLS;
        const {advancePx, ascentPx, descentPx} = this._fontBox, fontHeightPx = ascentPx + descentPx;
        const fitting = Math.min(largestCellPx(width, leastCells.width) / advancePx, largestCellPx(height, leastCells.height) / fontHeightPx);
        const fontScale = Number.isFinite(fitting) ? fitting : UNSCALED_FONT;
        return {
            columns: cellCount(width, advancePx, fontScale, leastCells.width),
            rows: cellCount(height, fontHeightPx, fontScale, leastCells.height),
            fontScale,
        };
    }
}

export function drawHostedCells(child: World, frames: HostedWorldFrames, passes: readonly RenderPassCtor[], createCanvas?: OffscreenCanvasFactory): void {
    installCellsBackend(child, new HostedCanvasCellPresenter(frames, createCanvas), passes);
    frames.onResize(() => child.resources.getOrCreate(FrameRedraw).request());
}
