import {describe, expect, test} from "../../engine/testing/harness";
import {Color} from "../../engine/rendering/color";
import {TextColor} from "../../engine/rendering/textColor";
import {CellKind, NO_COLOR} from "./cellFrame";
import type {CellBackgroundStyle, CellFrame} from "./cellFrame";
import {ScreenBuffer} from "./screenBuffer";
import {fittedCellFrame} from "./fittedCellFrame";
import {cellAt, screenRows} from "./testing/cellScene";

const DEPTH = 0;
const WHITE = Color.hex("#ffffff");
const GREY = Color.hex("#808080");
const RED = Color.hex("#ff0000");
const DEFAULT_BACKDROP: CellBackgroundStyle = {glyph: 0x20, foreground: TextColor.DEFAULT, background: TextColor.DEFAULT};
const BLACK_BACKDROP: CellBackgroundStyle = {...DEFAULT_BACKDROP, background: TextColor.packedRgb(Color.BLACK)};

function drawn(columns: number, rows: number, backdrop: CellBackgroundStyle, draw: (screen: ScreenBuffer) => void): CellFrame {
    const screen = new ScreenBuffer();
    screen.beginFrame({screenSize: {x: columns, y: rows}}, backdrop);
    draw(screen);
    return screen.toCellFrame();
}

function written(columns: number, rows: number, texts: readonly (readonly [string, number, number])[]): CellFrame {
    return drawn(columns, rows, DEFAULT_BACKDROP, screen => {
        for (const [text, x, y] of texts) screen.writeText(text, x, y, DEPTH, TextColor.DEFAULT, TextColor.DEFAULT);
    });
}

describe("a cell frame fitted to a view", () => {
    test("of the same size is a copy", () => {
        const frame = written(6, 2, [["same", 1, 1]]), copy = fittedCellFrame(frame, frame);
        expect(copy).toEqual(frame);
        expect(copy.glyph === frame.glyph).toBe(false);
    });

    test("gives the open half of a cell the background of its own world", () => {
        const frame = drawn(2, 1, BLACK_BACKDROP, screen => {
            screen.setRgbSplit(0, 0, DEPTH, RED, NO_COLOR);
            screen.setRgbSplit(1, 0, DEPTH, RED, WHITE);
        });
        const fitted = fittedCellFrame(frame, frame), cell = {kind: CellKind.Text, glyph: "▀", foreground: TextColor.packedRgb(RED)};
        expect([cellAt(fitted, 0, 0), cellAt(fitted, 1, 0)]).toEqual([{...cell, background: TextColor.packedRgb(Color.BLACK)}, {...cell, background: TextColor.packedRgb(WHITE)}]);
    });

    test("mixes the colours of the cells it puts together, those of the background too when it has a colour", () => {
        const frame = drawn(4, 2, BLACK_BACKDROP, screen => {
            for (let y = 0; y < 2; y++) screen.setRgb(0, y, DEPTH, WHITE);
            for (let y = 0; y < 2; y++) for (let x = 2; x < 4; x++) screen.setRgb(x, y, DEPTH, RED);
        });
        const {kind, rgb} = fittedCellFrame(frame, {width: 2, height: 1});
        expect([[...kind], [...rgb]]).toEqual([[CellKind.Rgb, CellKind.Rgb], [GREY, RED]]);
    });

    test("leaves the terminal's own background free where less than half is drawn", () => {
        const frame = drawn(4, 2, DEFAULT_BACKDROP, screen => {
            screen.setRgbSplit(0, 0, DEPTH, RED, NO_COLOR);
            screen.setRgb(2, 1, DEPTH, RED);
            screen.setRgb(3, 1, DEPTH, RED);
        });
        const fitted = fittedCellFrame(frame, {width: 2, height: 1});
        expect([fitted.kind[0], cellAt(fitted, 1, 0)]).toEqual([CellKind.Background, {kind: CellKind.Text, glyph: "▄", foreground: TextColor.packedRgb(RED), background: TextColor.DEFAULT}]);
    });

    test("keeps every character: text on the left, in the middle, on the right and at the bottom stays there", () => {
        const frame = written(40, 8, [["Score: 0", 0, 0], ["40", 38, 0], ["Paused", 17, 3], ["Space goes on", 27, 7]]);
        expect(screenRows(fittedCellFrame(frame, {width: 20, height: 4}))).toEqual([
            "Score: 0          40",
            "       Paused       ",
            "                    ",
            "       Space goes on",
        ]);
    });

    test("keeps lines below each other apart", () => {
        const frame = written(20, 8, [["one", 0, 0], ["two", 0, 1], ["three", 0, 6], ["four", 0, 7]]);
        expect(screenRows(fittedCellFrame(frame, {width: 10, height: 4})).map(row => row.trim())).toEqual(["one", "two", "three", "four"]);
    });

    test("cuts text that is longer than the view", () => {
        const frame = written(12, 2, [["Hello, world", 0, 0]]), fitted = fittedCellFrame(frame, {width: 6, height: 1});
        expect(screenRows(fitted)).toEqual(["Hello,"]);
        expect(cellAt(fitted, 0, 0).kind).toBe(CellKind.Text);
    });
});
