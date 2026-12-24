import type {World} from "../../../engine/core";
import {HostedPictureFrames} from "../../../engine/hostedWorlds/hostedPictureFrames";
import type {HostedPicture, HostedPictureRelease} from "../../../engine/hostedWorlds/hostedPictureFrames";
import type {HostedWorldFrames} from "../../../engine/hostedWorlds/hostedWorldFrames";
import {redrawOnResize} from "../../../engine/hostedWorlds/redrawOnResize";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import type {RenderPassCtor} from "../../../engine/rendering/renderPasses";
import {measuredFontBox} from "../../../engine/rendering/text/measuredFontBox";
import type {FontBox} from "../../../engine/rendering/text/measuredFontBox";
import type {CellFrame} from "../cellFrame";
import type {CellPresenter, CellPresenterSize, CellRepaint} from "../cellPresenter";
import {installCellsBackend} from "../cellsBackend";
import {CanvasCellPresenter, DEFAULT_CANVAS_CELL_FONT} from "../canvas";
import {newOffscreenCanvas, readableContextOf} from "./hostedCellCanvas";
import type {OffscreenCanvasFactory} from "./hostedCellCanvas";

interface FittedCells extends CellPresenterSize {
    readonly fontScale: number;
}

const UNSCALED_FONT = 1;
const LEAST_CELL_PX = 1;
const LEAST_CELLS = 1;
const RELEASED_CANVAS_PX = 0;
const NO_CELLS_PAINTED = 0;
const NO_CELLS: FittedCells = {columns: 0, rows: 0, fontScale: UNSCALED_FONT};

function largestCellPx(viewPx: number, leastCells: number): number {
    return Math.max(LEAST_CELL_PX, Math.floor(viewPx / leastCells));
}

function cellCount(viewPx: number, fontCellPx: number, fontScale: number, leastCells: number): number {
    const cellPx = Math.max(LEAST_CELL_PX, Math.round(fontCellPx * fontScale));
    return Math.max(LEAST_CELLS, leastCells, Math.floor(viewPx / cellPx));
}

export class HostedPictureCellPresenter implements CellPresenter {
    private readonly _cells: CanvasCellPresenter<OffscreenCanvas>;
    private readonly _shown: HostedPictureFrames;
    private readonly _fontBox: FontBox;
    private readonly _canvases: readonly OffscreenCanvas[];
    private readonly _context: OffscreenCanvasRenderingContext2D;
    private _picture: HostedPicture | undefined;
    private _canvasesReleased = false;

    public constructor(private readonly frames: HostedWorldFrames, private readonly onPictureLost: HostedPictureRelease, createCanvas: OffscreenCanvasFactory = newOffscreenCanvas) {
        const canvas = createCanvas(), atlasCanvas = createCanvas(), context = readableContextOf(canvas);
        readableContextOf(atlasCanvas);
        this._canvases = [canvas, atlasCanvas];
        this._context = context;
        this._cells = new CanvasCellPresenter<OffscreenCanvas>({canvas, context, atlasCanvas, devicePixelRatio: UNSCALED_FONT});
        this._fontBox = measuredFontBox(context, DEFAULT_CANVAS_CELL_FONT.sizeCssPx);
        this._shown = new HostedPictureFrames(frames, () => this.forgetPicture());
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
        this.restoreReleasedCanvases();
        this._cells.setDevicePixelRatio(this.fittedCells().fontScale);
        this._cells.resize(frame.width, frame.height);
        this._cells.present(frame, repaint);
        if (this._cells.takePaintedCells() === NO_CELLS_PAINTED && this._shown.shows(this._picture)) return;
        this._picture = this.paintedPicture();
        this._shown.show(this._picture, {x: width / frame.width, y: height / frame.height});
    }

    private paintedPicture(): HostedPicture {
        const {width, height} = this._canvases[0];
        return {width, height, rgba: this._context.getImageData(0, 0, width, height).data};
    }

    private forgetPicture(): void {
        this._picture = undefined;
        this._canvasesReleased = true;
        for (const canvas of this._canvases) canvas.width = canvas.height = RELEASED_CANVAS_PX;
        this.onPictureLost();
    }

    private restoreReleasedCanvases(): void {
        if (!this._canvasesReleased) return;
        this._canvasesReleased = false;
        this._cells.restoreCanvases();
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
    installCellsBackend(child, new HostedPictureCellPresenter(frames, () => child.resources.getOrCreate(FrameRedraw).request(), createCanvas), passes);
    redrawOnResize(child, frames);
}
