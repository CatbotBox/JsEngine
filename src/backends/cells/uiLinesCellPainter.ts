import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "../../engine/rendering/screenUnits";
import type {ClippedLine} from "../../engine/ui/lines/uiLineClip";
import type {ReadonlyUiLines} from "../../engine/ui/lines/uiLines";
import {UiLinesPainter} from "../../engine/ui/lines/uiLinesPainter";
import type {UiLineDirection, UiLineStyle} from "../../engine/ui/lines/uiLinesPainter";
import {UiLineWalk} from "../../engine/ui/lines/uiLineWalk";
import type {SnappedUiRect} from "../../engine/ui/node/uiSnapping";
import type {ScreenBuffer} from "./screenBuffer";

const UI_DEPTH = -Infinity;
const HORIZONTAL_GLYPH = 0x2500;
const VERTICAL_GLYPH = 0x2502;
const RISING_GLYPH = 0x2571;
const FALLING_GLYPH = 0x2572;
const POINT_GLYPH = 0x253C;
const GLYPH_SECTORS_PER_HALF_TURN = 8;
const QUARTER_TURNS_PER_HALF_TURN = 2;

export function cellLineGlyph(direction: UiLineDirection): number {
    const across = Math.abs(direction.x), down = Math.abs(direction.y) * SCREEN_UNIT_HEIGHT_PER_WIDTH;
    if (across === 0 && down === 0) return POINT_GLYPH;
    const sectorHalf = Math.PI / GLYPH_SECTORS_PER_HALF_TURN;
    if (down <= across * Math.tan(sectorHalf)) return HORIZONTAL_GLYPH;
    if (down >= across * Math.tan(Math.PI / QUARTER_TURNS_PER_HALF_TURN - sectorHalf)) return VERTICAL_GLYPH;
    return (direction.x > 0) === (direction.y > 0) ? FALLING_GLYPH : RISING_GLYPH;
}

export class UiLinesCellPainter extends UiLinesPainter<ScreenBuffer> {
    private readonly _walk = new UiLineWalk();

    public constructor(lines: ReadonlyUiLines) {
        super(lines);
    }

    protected drawLine(screen: ScreenBuffer, line: ClippedLine, direction: UiLineDirection, style: UiLineStyle, visible: SnappedUiRect): void {
        const glyph = cellLineGlyph(direction), color = style.color, walk = this._walk.begin(line.x0, line.y0, line.x1, line.y1);
        while (walk.next()) {
            const x = walk.x, y = walk.y;
            if (x >= visible.left && x < visible.right && y >= visible.top && y < visible.bottom) screen.setGlyphOverBackground(x, y, UI_DEPTH, glyph, color);
        }
    }
}
