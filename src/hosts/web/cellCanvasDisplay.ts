import {CanvasCellPresenter} from "../../backends/cells/canvas";
import type {CellFrame} from "../../backends/cells/cellFrame";
import {CanvasDisplay} from "./canvasDisplay";
import type {CellArea} from "./cellArea";
import type {CellWorldDisplay} from "./worldDisplay";
import {FIXED_TERMINAL_LIMITS, fixedTerminalSizeFromQuery} from "./pageQueryParameters";
import type {FixedTerminalSize} from "./pageQueryParameters";
import type {CellSurfaceSize} from "./worldWorkerProtocol";

const VISIBLE = true;

function fittedCells(availableDevicePx: number, cellDevicePx: number, min: number): number {
    return Math.min(FIXED_TERMINAL_LIMITS.max, Math.max(min, Math.floor(availableDevicePx / cellDevicePx)));
}

export class CellCanvasDisplay extends CanvasDisplay<CellFrame> implements CellWorldDisplay {
    private readonly presenter: CanvasCellPresenter<HTMLCanvasElement>;

    public constructor(container: HTMLElement, private readonly fixed: FixedTerminalSize = {}, visible: boolean = VISIBLE) {
        super(container);
        this.presenter = new CanvasCellPresenter<HTMLCanvasElement>({
            canvas: this.canvas,
            context: this.shell.context2d(),
            atlasCanvas: document.createElement("canvas"),
            devicePixelRatio: this.shell.devicePixelRatio(),
        });
        this.shell.mount(this.fit, visible);
    }

    public surfaceSize(): CellSurfaceSize {
        const {columns, rows} = this.presenter.size();
        return {kind: "cells", columns, rows};
    }

    public onResize(listener: () => void): () => void {
        return this.presenter.onResize(listener);
    }

    public presentCells(frame: CellFrame, onPresented: () => void): void {
        this.shell.present(frame, onPresented);
    }

    public cellArea(): CellArea {
        const {columns, rows} = this.presenter.size();
        return this.areaOf(columns, rows);
    }

    protected override draw(frame: CellFrame): void {
        this.presenter.present(frame);
    }

    private readonly fit = (): void => {
        const presenter = this.presenter;
        presenter.setDevicePixelRatio(this.shell.devicePixelRatio());
        const ratio = presenter.devicePixelRatio;
        const bounds = this.shell.containerBounds();
        presenter.resize(
            this.fixed.columns ?? fittedCells(bounds.width * ratio, presenter.cellWidthDevicePx, FIXED_TERMINAL_LIMITS.minColumns),
            this.fixed.rows ?? fittedCells(bounds.height * ratio, presenter.cellHeightDevicePx, FIXED_TERMINAL_LIMITS.minRows),
        );
        this.setCssSize(this.canvas.width / ratio, this.canvas.height / ratio);
    };
}

export function cellCanvasDisplayFromQuery(container: HTMLElement, search: string, visible: boolean = VISIBLE): CellCanvasDisplay {
    return new CellCanvasDisplay(container, fixedTerminalSizeFromQuery(search), visible);
}
