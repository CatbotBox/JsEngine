import {copyCellFrame} from "../cellFrame";
import type {CellFrame} from "../cellFrame";
import type {CellPresenter, CellPresenterSize} from "../cellPresenter";

export class FrameKeeper implements CellPresenter {
    public lastFrame: CellFrame | undefined;

    public constructor(private readonly columns: number, private readonly rows: number) {
    }

    public size(): CellPresenterSize {
        return {columns: this.columns, rows: this.rows};
    }

    public onResize(): () => void {
        return () => undefined;
    }

    public start(): void {
    }

    public stop(): void {
    }

    public present(frame: CellFrame): void {
        this.lastFrame = copyCellFrame(frame);
    }
}
