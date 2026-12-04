import type {CanvasFontFace} from "../../rendering/text/canvasFontFace";
import type {UiTextMetrics} from "../text/textMetrics";
import type {UiFontTextPainter} from "./uiFontTextPainter";

export const FONT_CARET_UNITS = 0.25;

export class UiFontTextMetrics implements UiTextMetrics {
    public readonly caretUnits = FONT_CARET_UNITS;

    public constructor(private readonly face: CanvasFontFace, public readonly painter: UiFontTextPainter) {
    }

    public advanceOf(codePoint: number): number {
        return this.face.advanceUnits(codePoint);
    }
}
