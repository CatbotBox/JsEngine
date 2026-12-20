import type {TextColor} from "../../rendering/textColor";
import type {UiDrawPainter} from "../node/uiDrawList";
import {SnappedUiRect} from "../node/uiSnapping";
import {ClippedLine} from "./uiLineClip";
import {UI_LINE_FLOATS, UI_LINE_X0, UI_LINE_X1, UI_LINE_Y0, UI_LINE_Y1} from "./uiLines";
import type {ReadonlyUiLines} from "./uiLines";

export interface UiLineDirection {
    readonly x: number;
    readonly y: number;
}

export interface UiLineStyle {
    readonly color: TextColor;
    readonly thickness: number;
    readonly deviceUnitsPerUiUnitX: number;
}

export interface UiLineSink<Target> {
    drawLine(target: Target, line: ClippedLine, direction: UiLineDirection, style: UiLineStyle, visible: SnappedUiRect): void;
}

class MutableLineDirection implements UiLineDirection {
    public x = 0;
    public y = 0;
}

class MutableLineStyle implements UiLineStyle {
    public color = 0 as TextColor;
    public thickness = 0;
    public deviceUnitsPerUiUnitX = 0;
}

export abstract class UiLinesPainter<Target> implements UiDrawPainter<Target>, UiLineSink<Target> {
    private _contentWidth = 0;
    private _contentHeight = 0;
    private readonly _visible = new SnappedUiRect();
    private readonly _written = new SnappedUiRect();
    private readonly _clipped = new ClippedLine();
    private readonly _direction = new MutableLineDirection();
    private readonly _style = new MutableLineStyle();

    protected constructor(private readonly _lines: ReadonlyUiLines) {
    }

    public contentVersion(): number {
        return this._lines.version;
    }

    public placeContent(widthUnits: number, heightUnits: number): void {
        this._contentWidth = widthUnits;
        this._contentHeight = heightUnits;
    }

    public paint(target: Target, area: SnappedUiRect, clip: SnappedUiRect, shapeClipOrNone?: SnappedUiRect): void {
        this.placeLines(target, area, clip, shapeClipOrNone, this);
    }

    public placeLines<SinkTarget>(target: SinkTarget, area: SnappedUiRect, clip: SnappedUiRect, shapeClipOrNone: SnappedUiRect | undefined, sink: UiLineSink<SinkTarget>): void {
        const lines = this._lines;
        if (lines.count === 0 || !(this._contentWidth > 0) || !(this._contentHeight > 0)) return;
        const visible = this._visible.set(area.left, area.top, area.right, area.bottom).intersect(shapeClipOrNone ?? clip);
        const written = this._written.set(visible.left, visible.top, visible.right, visible.bottom).intersect(clip);
        if (written.isEmpty) return;
        const scaleX = (area.right - area.left) / this._contentWidth, scaleY = (area.bottom - area.top) / this._contentHeight;
        const points = lines.points, clipped = this._clipped, direction = this._direction, style = this._style;
        style.deviceUnitsPerUiUnitX = scaleX;
        for (let line = 0; line < lines.count; line++) {
            const base = line * UI_LINE_FLOATS;
            const x0 = area.left + points[base + UI_LINE_X0] * scaleX, y0 = area.top + points[base + UI_LINE_Y0] * scaleY;
            const x1 = area.left + points[base + UI_LINE_X1] * scaleX, y1 = area.top + points[base + UI_LINE_Y1] * scaleY;
            if (!clipped.clip(x0, y0, x1, y1, visible.left, visible.top, visible.right, visible.bottom)) continue;
            direction.x = x1 - x0;
            direction.y = y1 - y0;
            style.color = lines.colors[line] as TextColor;
            style.thickness = lines.thicknesses[line];
            sink.drawLine(target, clipped, direction, style, written);
        }
    }

    public abstract drawLine(target: Target, line: ClippedLine, direction: UiLineDirection, style: UiLineStyle, visible: SnappedUiRect): void;
}
