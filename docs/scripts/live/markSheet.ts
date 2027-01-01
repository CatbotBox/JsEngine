import type {UiLines} from "@jsengine/engine/ui/lines";
import {inkOf} from "../look/readerLook";
import type {InkName} from "../look/readerLook";
import type {DocsPalette} from "../../generated/resources";

export interface MarkBox {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
}

export type MarkShape = "frame" | "underline";

export interface MarkStyle {
    readonly shape: MarkShape;
    readonly ink: InkName;
    readonly thickness: number;
    readonly shadeThickness: number;
}

interface Mark extends MarkBox {
    readonly style: MarkStyle;
}

const SHADE_INK: InkName = "page";
const NO_SHADE = 0;

function isSameMark(a: Mark, b: Mark | undefined): boolean {
    return b !== undefined && a.style === b.style && a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;
}

function drawMark(lines: UiLines, {left, top, right, bottom, style: {shape}}: Mark, palette: Readonly<DocsPalette>, ink: InkName, thickness: number): void {
    const colour = inkOf(palette, ink)!;
    lines.line(left, bottom, right, bottom, colour, thickness);
    if (shape === "underline") return;
    lines.line(left, top, right, top, colour, thickness);
    lines.line(left, top, left, bottom, colour, thickness);
    lines.line(right, top, right, bottom, colour, thickness);
}

export class MarkSheet {
    private _drawn: readonly Mark[] = [];
    private _marks: Mark[] = [];
    private _palette: Readonly<DocsPalette> | undefined;

    public add({left, top, right, bottom}: MarkBox, style: MarkStyle): void {
        this._marks.push({left, top, right, bottom, style});
    }

    public drawInto(lines: UiLines, palette: Readonly<DocsPalette>): void {
        const marks = this._marks;
        this._marks = [];
        if (palette === this._palette && marks.length === this._drawn.length && marks.every((mark, index) => isSameMark(mark, this._drawn[index]))) return;
        this._drawn = marks;
        this._palette = palette;
        lines.clear();
        for (const mark of marks) if (mark.style.shadeThickness !== NO_SHADE) drawMark(lines, mark, palette, SHADE_INK, mark.style.shadeThickness);
        for (const mark of marks) drawMark(lines, mark, palette, mark.style.ink, mark.style.thickness);
    }
}
