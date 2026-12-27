import {describe, expect, test} from "../../../engine/testing/harness";
import {ScreenBuffer} from "../../../backends/cells/screenBuffer";
import type {CellBackgroundStyle} from "../../../backends/cells/cellFrame";
import {Color} from "../../../engine/rendering/color";
import {ScreenSize} from "../../../engine/rendering/screenSize";
import {TextColor} from "../../../engine/rendering/textColor";
import {AnsiCellEncoder} from "./ansiCellEncoder";
import {glyphText} from "./glyphText";

const WIDTH = 4, HEIGHT = 1;
const FG = (c: number) => `\x1b[38;2;${(c >> 16) & 255};${(c >> 8) & 255};${c & 255}m`;
const BG = (c: number) => `\x1b[48;2;${(c >> 16) & 255};${(c >> 8) & 255};${c & 255}m`;
const RESET = "\x1b[0m";
const DEFAULT_BG = "\x1b[49m";
const DOT_BACKGROUND: CellBackgroundStyle = {glyph: ".".codePointAt(0)!, foreground: TextColor.DEFAULT, background: TextColor.DEFAULT};

function makeBuffer(background: CellBackgroundStyle = DOT_BACKGROUND, width = WIDTH, height = HEIGHT): ScreenBuffer {
    const screenSize = new ScreenSize();
    screenSize.x = width;
    screenSize.y = height;
    const buffer = new ScreenBuffer();
    buffer.beginFrame({screenSize}, background);
    return buffer;
}

function encode(buffer: ScreenBuffer): string {
    return new AnsiCellEncoder().encodeRows(buffer.toCellFrame()).join("\n");
}

function split(buffer: ScreenBuffer, ...halves: [top: (number | null)[], bottom: (number | null)[]]): void {
    const [top, bottom] = halves.map(values => ({
        depth: Float32Array.from({length: WIDTH}, (_, x) => values[x] == null ? Number.POSITIVE_INFINITY : 1),
        color: Int32Array.from({length: WIDTH}, (_, x) => values[x] ?? 0),
    }));
    buffer.mergeRgbSplitLayer(top.depth, top.color, bottom.depth, bottom.color);
}

const RED = Color.hex("#ff0000"), GREEN = Color.hex("#00ff00"), BLUE = Color.hex("#0000ff"), BLACK = Color.hex("#000000");

describe("AnsiCellEncoder half-block cells", () => {
    const CASES: [proves: string, top: (number | null)[], bottom: (number | null)[], encoded: string][] = [
        ["a split cell is foreground top, background bottom and the upper half block", [RED], [BLUE], FG(RED) + BG(BLUE) + "▀" + "..."],
        ["an uncovered bottom half shows the console background under the upper half block", [RED], [], DEFAULT_BG + FG(RED) + "▀" + "..."],
        ["an uncovered top half shows the console background above the lower half block", [], [BLUE], DEFAULT_BG + FG(BLUE) + "▄" + "..."],
        ["a black covered half is not mistaken for an uncovered one", [BLACK], [], DEFAULT_BG + FG(BLACK) + "▀" + "..."],
        ["equal halves are a plain color cell and share runs with neighbours", [GREEN, GREEN], [GREEN, GREEN], BG(GREEN) + "  " + ".."],
        ["identical split cells continue the run with just the glyph, and only changed colors re-escape", [RED, RED, RED, RED], [BLUE, BLUE, GREEN, GREEN], FG(RED) + BG(BLUE) + "▀▀" + BG(GREEN) + "▀▀"],
        ["a solid cell after a split cell with the same bottom color needs no new escape", [RED, BLUE], [BLUE, BLUE], FG(RED) + BG(BLUE) + "▀" + " " + ".."],
    ];
    for (const [proves, top, bottom, encoded] of CASES) {
        test(proves, () => {
            const buffer = makeBuffer();
            split(buffer, top, bottom);
            expect(encode(buffer)).toBe(encoded + RESET);
        });
    }

    test("an uncovered half reuses a colored console background's own escapes", () => {
        const consoleBackground = "\x1b[44m\x1b[30m ";
        const buffer = makeBuffer({glyph: 0x20, foreground: TextColor.BLACK, background: TextColor.BLUE});
        split(buffer, [RED, RED], [null, GREEN]);
        expect(encode(buffer)).toBe("\x1b[44m\x1b[30m" + FG(RED) + "▀" + BG(GREEN) + "▀" + consoleBackground + " " + RESET);
    });

    test("a nearer text cell overrides a split cell, and the split cell after it escapes its colors again", () => {
        const buffer = makeBuffer();
        split(buffer, [RED, RED, RED], [BLUE, BLUE, BLUE]);
        buffer.setText(1, 0, 0.5, 0x58, TextColor.DEFAULT, TextColor.DEFAULT);
        const splitCell = FG(RED) + BG(BLUE) + "▀";
        expect(encode(buffer)).toBe(splitCell + RESET + "X" + RESET + splitCell + "." + RESET);
    });
});

describe("AnsiCellEncoder background style", () => {
    test("a style change between frames re-encodes the background", () => {
        const encoder = new AnsiCellEncoder();
        const first = makeBuffer({glyph: 0x20, foreground: TextColor.BLACK, background: TextColor.BLACK}, 1);
        const second = makeBuffer({glyph: 0x2E, foreground: TextColor.DEFAULT, background: TextColor.rgb(1, 2, 3)}, 1);
        expect(encoder.encodeRows(first.toCellFrame())).toEqual(["\x1b[40m\x1b[30m " + RESET]);
        expect(encoder.encodeRows(second.toCellFrame())).toEqual([BG(Color.hex("#010203")) + "." + RESET]);
    });
});

describe("AnsiCellEncoder text cells", () => {
    test("a text run starts from a reset, escapes only colour changes and resets before the next non-text cell", () => {
        const buffer = makeBuffer(DOT_BACKGROUND, 5);
        buffer.setText(0, 0, 0, 0x41, TextColor.GREEN, TextColor.DEFAULT);
        buffer.setText(1, 0, 0, 0x42, TextColor.GREEN, TextColor.DEFAULT);
        buffer.setText(2, 0, 0, 0x43, TextColor.DEFAULT, TextColor.BLUE);
        expect(encode(buffer)).toBe(RESET + "\x1b[32mAB" + "\x1b[39m\x1b[44mC" + RESET + ".." + RESET);
    });

    test("palette, bright, 256-colour, RGB and default colours map to their SGR codes", () => {
        const buffer = makeBuffer(DOT_BACKGROUND, 5);
        buffer.setText(0, 0, 0, 0x61, TextColor.RED, TextColor.WHITE);
        buffer.setText(1, 0, 0, 0x62, TextColor.BRIGHT_RED, TextColor.BRIGHT_WHITE);
        buffer.setText(2, 0, 0, 0x63, TextColor.palette(200), TextColor.palette(17));
        buffer.setText(3, 0, 0, 0x64, TextColor.rgb(1, 2, 3), TextColor.rgb(4, 5, 6));
        buffer.setText(4, 0, 0, 0x65, TextColor.DEFAULT, TextColor.DEFAULT);
        expect(encode(buffer)).toBe(RESET
            + "\x1b[31m\x1b[47ma"
            + "\x1b[91m\x1b[107mb"
            + "\x1b[38;5;200m\x1b[48;5;17mc"
            + "\x1b[38;2;1;2;3m\x1b[48;2;4;5;6md"
            + "\x1b[39m\x1b[49me"
            + RESET);
    });

    test("control characters never reach the terminal and astral glyphs stay whole", () => {
        expect(glyphText(0x1b)).toBe("�");
        expect(glyphText(0x0a)).toBe("�");
        expect(glyphText(0x7f)).toBe("�");
        expect(glyphText(0x9b)).toBe("�");
        expect(glyphText(Color.hex("#110000"))).toBe("�");
        expect(glyphText(0x1F600)).toBe("😀");
        expect(glyphText(0xA0)).toBe(" ");
    });

    test("a frame with no columns encodes each row as a lone reset, and no rows as nothing", () => {
        const encodeSized = (width: number, height: number) => new AnsiCellEncoder().encodeRows(makeBuffer(DOT_BACKGROUND, width, height).toCellFrame());
        expect(encodeSized(0, 2)).toEqual([RESET, RESET]);
        expect(encodeSized(3, 0)).toEqual([]);
    });
});
