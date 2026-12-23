import {describe, expect, test} from "../testing/harness";
import {TextSprite} from "./textSprite";
import {TRANSPARENT_GLYPH} from "./textCellRow";
import type {TextCellRow} from "./textCellRow";
import {TextColor} from "./textColor";

const TRANSPARENT_MARK = ".";

function visible(row: TextCellRow): string {
    let text = "";
    for (let x = 0; x < row.width; x++) {
        const glyph = row.glyphs[x];
        text += glyph === TRANSPARENT_GLYPH ? TRANSPARENT_MARK : String.fromCodePoint(glyph);
    }
    return text;
}

function rowsOf(sprite: TextSprite): string[] {
    return Array.from({length: sprite.sizeY}, (_, y) => visible(sprite.rowAt(y)));
}

function colorsOf(row: TextCellRow, colors: ArrayLike<TextColor>): TextColor[] {
    return Array.from({length: row.width}, (_, x) => colors[x]);
}

describe("TextSprite cells", () => {
    const texts: readonly (readonly [string, readonly string[], string | undefined, readonly string[], number])[] = [
        ["one cell per code point", ["abc", "de"], " ", ["abc", "de"], 3],
        ["an astral character is one cell, not two UTF-16 units", ["a😀b"], " ", ["a😀b"], 3],
        ["the transparent char becomes a transparent cell", ["a b"], " ", ["a.b"], 3],
        ["no transparent char keeps every character", ["a b"], undefined, ["a b"], 3],
        ["a transparent char of two code points keeps every character", ["a b"], "ab", ["a b"], 3],
        ["an empty transparent char keeps every character", ["a b"], "", ["a b"], 3],
        ["escape sequences are glyphs, never parsed", ["\x1b[31mab"], " ", ["\x1b[31mab"], 7],
    ];
    for (const [name, image, transparentChar, cells, width] of texts) {
        test(name, () => {
            const img = new TextSprite();
            img.transparentChar = transparentChar;
            img.image = [...image];
            expect([rowsOf(img), img.sizeX, img.sizeY]).toEqual([[...cells], width, image.length]);
        });
    }

    test("changing the transparent char recalculates the cells", () => {
        const img = new TextSprite();
        img.image = ["a-b c"];
        expect(rowsOf(img)).toEqual(["a-b.c"]);
        img.transparentChar = "-";
        expect(rowsOf(img)).toEqual(["a.b c"]);
    });

    test("a shorter line leaves no stale cells behind and reuses its row", () => {
        const img = new TextSprite();
        img.image = ["abcdefgh"];
        expect(img.rowAt(0).width).toBe(8);
        const rowRef = img.rowAt(0);

        img.image = ["xy"];
        expect(img.rowAt(0).width).toBe(2);
        expect(rowsOf(img)).toEqual(["xy"]);
        expect(img.sizeX).toBe(2);
        expect(img.rowAt(0)).toBe(rowRef);
    });

    test("fewer rows then more rows again rebuilds cleanly and reuses the rows", () => {
        const img = new TextSprite();
        img.image = ["aa", "bb", "cc"];
        const lastRow = img.rowAt(2);
        expect(img.sizeY).toBe(3);
        img.image = ["dd"];
        expect(img.sizeY).toBe(1);
        expect(() => img.rowAt(1)).toThrow("outside");
        img.image = ["ee", "ff", "gg"];
        expect(rowsOf(img)).toEqual(["ee", "ff", "gg"]);
        expect(img.sizeY).toBe(3);
        expect(img.rowAt(2)).toBe(lastRow);
    });

    test("sprite-wide colours apply to every cell of the image text, default colours otherwise", () => {
        const img = new TextSprite();
        img.image = ["ab"];
        expect(colorsOf(img.rowAt(0), img.rowAt(0).foregrounds)).toEqual([TextColor.DEFAULT, TextColor.DEFAULT]);
        img.foreground = TextColor.GREEN;
        img.background = TextColor.rgb(1, 2, 3);
        expect(colorsOf(img.rowAt(0), img.rowAt(0).foregrounds)).toEqual([TextColor.GREEN, TextColor.GREEN]);
        expect(colorsOf(img.rowAt(0), img.rowAt(0).backgrounds)).toEqual([TextColor.rgb(1, 2, 3), TextColor.rgb(1, 2, 3)]);
        img.image = ["xyz"];
        expect(colorsOf(img.rowAt(0), img.rowAt(0).foregrounds)).toEqual([TextColor.GREEN, TextColor.GREEN, TextColor.GREEN]);
    });

    test("styled rows set every cell's glyph and colours; image reads back their text", () => {
        const img = new TextSprite();
        img.setStyledRows([
            {width: 3, glyphs: [0x41, TRANSPARENT_GLYPH, 0x42], foregrounds: [TextColor.RED, TextColor.DEFAULT, TextColor.BLUE], backgrounds: [TextColor.DEFAULT, TextColor.DEFAULT, TextColor.WHITE]},
            {width: 1, glyphs: [0x43], foregrounds: [TextColor.DEFAULT], backgrounds: [TextColor.palette(200)]},
        ]);
        expect(img.sizeX).toBe(3);
        expect(img.sizeY).toBe(2);
        expect(rowsOf(img)).toEqual(["A.B", "C"]);
        expect(colorsOf(img.rowAt(0), img.rowAt(0).foregrounds)).toEqual([TextColor.RED, TextColor.DEFAULT, TextColor.BLUE]);
        expect(colorsOf(img.rowAt(1), img.rowAt(1).backgrounds)).toEqual([TextColor.palette(200)]);
        expect(img.image).toEqual(["A B", "C"]);
    });

    test("sprite-wide colours and the transparent char do not overwrite styled rows; image text does", () => {
        const img = new TextSprite();
        img.setStyledRows([{width: 1, glyphs: [0x41], foregrounds: [TextColor.RED], backgrounds: [TextColor.DEFAULT]}]);
        img.foreground = TextColor.GREEN;
        img.transparentChar = "A";
        expect(rowsOf(img)).toEqual(["A"]);
        expect(img.rowAt(0).foregrounds[0]).toBe(TextColor.RED);

        img.image = ["AB"];
        expect(rowsOf(img)).toEqual([".B"]);
        expect(img.rowAt(0).foregrounds[1]).toBe(TextColor.GREEN);
    });
});
