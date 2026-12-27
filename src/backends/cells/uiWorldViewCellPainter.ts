import type {Color} from "../../engine/rendering/color";
import type {TextColor} from "../../engine/rendering/textColor";
import type {UiDrawPainter} from "../../engine/ui/node/uiDrawList";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {ReadonlyUiWorldView} from "../../engine/ui/node/uiWorldView";
import {UiWorldViewShownFrame} from "../../engine/ui/node/uiWorldView";
import type {UiWorldViewDrawer} from "../../engine/ui/node/uiWorldViewDrawer";
import {CellKind, isCellFrame} from "./cellFrame";
import type {CellFrame} from "./cellFrame";
import type {ScreenBuffer} from "./screenBuffer";

const UI_DEPTH = -Infinity;

function copyCell(screen: ScreenBuffer, frame: CellFrame, index: number, x: number, y: number): void {
    switch (frame.kind[index]) {
        case CellKind.Text:
            screen.setText(x, y, UI_DEPTH, frame.glyph[index], frame.foreground[index] as TextColor, frame.background[index] as TextColor);
            break;
        case CellKind.Rgb:
            screen.setRgb(x, y, UI_DEPTH, frame.rgb[index] as Color);
            break;
        case CellKind.RgbSplit:
            screen.setRgbSplit(x, y, UI_DEPTH, frame.rgbTop[index] as Color, frame.rgb[index] as Color);
            break;
        default: {
            const style = frame.backgroundStyle;
            screen.setText(x, y, UI_DEPTH, style.glyph, style.foreground, style.background);
        }
    }
}

export class UiWorldViewCellPainter implements UiDrawPainter<ScreenBuffer> {
    private _frame: unknown = undefined;
    private _cells: CellFrame | undefined;
    private readonly _shown = new UiWorldViewShownFrame();

    public constructor(private readonly _view: ReadonlyUiWorldView, private readonly _drawer: UiWorldViewDrawer) {
    }

    public contentVersion(): number {
        return this._shown.versionOf(this._view);
    }

    public paint(screen: ScreenBuffer, area: SnappedUiRect, clip: SnappedUiRect): void {
        const source = this._view.source;
        if (source === undefined) return;
        this._drawer.painted(this._view, area.right - area.left, area.bottom - area.top);
        const frame = this.cellsOf(source.frame);
        if (frame === undefined) return;
        const left = Math.max(area.left, clip.left), top = Math.max(area.top, clip.top);
        const right = Math.min(area.right, clip.right, area.left + frame.width);
        const bottom = Math.min(area.bottom, clip.bottom, area.top + frame.height);
        for (let y = top; y < bottom; y++) {
            const row = (y - area.top) * frame.width - area.left;
            for (let x = left; x < right; x++) copyCell(screen, frame, row + x, x, y);
        }
        source.frameShown();
    }

    private cellsOf(frame: unknown): CellFrame | undefined {
        if (frame === this._frame) return this._cells;
        this._frame = frame;
        this._cells = isCellFrame(frame) ? frame : undefined;
        return this._cells;
    }
}
