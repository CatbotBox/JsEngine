import {CellKind} from "../../src/backends/cells/cellFrame";
import type {CellBackgroundStyle, CellFrame} from "../../src/backends/cells/cellFrame";
import {ScreenBuffer} from "../../src/backends/cells/screenBuffer";
import {TextColor} from "../../src/engine/rendering/textColor";
import type {CellGridSize} from "./phases";

const SPACE_CODE_POINT = 0x20;
const FIRST_LETTER_CODE_POINT = 0x41;
const LETTER_COUNT = 26;
const RGB_MASK = 0xFFFFFF;
const COLOR_STEP_PER_FRAME = 0x010307;
const BAND_ROWS = 2;
const TEXT_EVERY_NTH_COLUMN = 3;
const EDITOR_CHROME_CELLS = 2;
const UI_DEPTH = -Infinity;
const BACKGROUND_STYLE: CellBackgroundStyle = {glyph: SPACE_CODE_POINT, foreground: TextColor.DEFAULT, background: TextColor.DEFAULT};

export class CellFrameSource {
    private readonly frame: CellFrame;

    public constructor(private readonly grid: CellGridSize) {
        const cells = grid.columns * grid.rows;
        this.frame = {
            width: grid.columns, height: grid.rows,
            kind: new Uint8Array(cells), glyph: new Uint32Array(cells), foreground: new Uint32Array(cells), background: new Uint32Array(cells),
            rgb: new Int32Array(cells), rgbTop: new Int32Array(cells), backgroundStyle: BACKGROUND_STYLE,
        };
        for (let row = 0; row < grid.rows; row++) this.paintRow(row, 0);
    }

    public next(frameIndex: number): CellFrame {
        const bandTop = (frameIndex * BAND_ROWS) % Math.max(1, this.grid.rows - BAND_ROWS);
        for (let row = bandTop; row < bandTop + BAND_ROWS; row++) this.paintRow(row, frameIndex);
        return this.frame;
    }

    private paintRow(row: number, frameIndex: number): void {
        const frame = this.frame, rgb = (frameIndex * COLOR_STEP_PER_FRAME) & RGB_MASK;
        for (let column = 0; column < frame.width; column++) {
            const index = row * frame.width + column;
            if (column % TEXT_EVERY_NTH_COLUMN === 0) {
                frame.kind[index] = CellKind.Text;
                frame.glyph[index] = FIRST_LETTER_CODE_POINT + (column + frameIndex) % LETTER_COUNT;
                frame.foreground[index] = TextColor.packedRgb(rgb);
                frame.background[index] = TextColor.DEFAULT;
            } else {
                frame.kind[index] = CellKind.RgbSplit;
                frame.rgbTop[index] = rgb;
                frame.rgb[index] = rgb ^ RGB_MASK;
            }
        }
    }
}

export class CellFrameTarget {
    private readonly screen = new ScreenBuffer();

    public constructor(grid: CellGridSize) {
        this.screen.beginFrame({screenSize: {x: grid.columns + 2 * EDITOR_CHROME_CELLS, y: grid.rows + 2 * EDITOR_CHROME_CELLS}}, BACKGROUND_STYLE);
    }

    public draw(frame: CellFrame): void {
        const screen = this.screen;
        for (let row = 0; row < frame.height; row++) {
            const y = row + EDITOR_CHROME_CELLS;
            for (let column = 0; column < frame.width; column++) {
                const index = row * frame.width + column, x = column + EDITOR_CHROME_CELLS;
                switch (frame.kind[index]) {
                    case CellKind.Text:
                        screen.setText(x, y, UI_DEPTH, frame.glyph[index], frame.foreground[index] as TextColor, frame.background[index] as TextColor);
                        break;
                    case CellKind.Rgb:
                        screen.setRgb(x, y, UI_DEPTH, frame.rgb[index]);
                        break;
                    case CellKind.RgbSplit:
                        screen.setRgbSplit(x, y, UI_DEPTH, frame.rgbTop[index], frame.rgb[index]);
                        break;
                    default:
                        screen.fillBackground(x, y, UI_DEPTH, frame.backgroundStyle.background);
                }
            }
        }
    }
}
