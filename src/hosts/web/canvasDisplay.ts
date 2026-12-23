import {CanvasDisplayShell} from "./canvasDisplayShell";
import type {CellArea} from "./cellArea";

export abstract class CanvasDisplay<Frame> {
    protected readonly shell: CanvasDisplayShell<Frame>;

    protected constructor(container: HTMLElement) {
        this.shell = new CanvasDisplayShell<Frame>(container, frame => this.draw(frame), frame => this.discard(frame));
    }

    protected abstract draw(frame: Frame): void;

    protected discard(_frame: Frame): void {
    }

    public get canvas(): HTMLCanvasElement {
        return this.shell.canvas;
    }

    public show(): void {
        this.shell.show();
    }

    public hide(): void {
        this.shell.hide();
    }

    public dispose(): void {
        this.shell.dispose();
    }

    public focus(): void {
        this.shell.focus();
    }

    public setCursor(cursor: string): void {
        this.shell.setCursor(cursor);
    }

    public showStatus(text: string): void {
        this.shell.showStatus(text);
    }

    public hideStatus(): void {
        this.shell.hideStatus();
    }

    public showError(text: string): void {
        this.shell.showError(text);
    }

    protected areaOf(columns: number, rows: number): CellArea {
        const {left, top, width, height} = this.canvas.getBoundingClientRect();
        return {left, top, width, height, columns, rows};
    }

    protected setCssSize(widthPx: number, heightPx: number): void {
        const style = this.canvas.style;
        style.width = `${widthPx}px`;
        style.height = `${heightPx}px`;
    }
}
