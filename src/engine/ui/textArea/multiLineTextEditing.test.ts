import {describe, expect, test} from "../../testing/harness";
import {COLLAPSE_SELECTION, EXTEND_SELECTION} from "../text/textEditing";
import {lineBreakableCodePoints, MultiLineTextEditing} from "./multiLineTextEditing";

function editingOf(text: string, anchor: number, caret: number): MultiLineTextEditing {
    const editing = new MultiLineTextEditing();
    editing.reset(text);
    editing.placeCaretAt(anchor, COLLAPSE_SELECTION);
    editing.placeCaretAt(caret, EXTEND_SELECTION);
    return editing;
}

describe("MultiLineTextEditing", () => {
    test("pasted text keeps its line breaks as line feeds and drops other control characters", () => {
        expect(String.fromCodePoint(...lineBreakableCodePoints("a\r\nb\rc\nd\te"))).toBe("a\nb\nc\nde");
    });

    test("a line break replaces the selection, leaves the caret after it and undoes as one step", () => {
        const editing = editingOf("abcd", 1, 3);
        expect(editing.insertLineBreak()).toBe(true);
        expect([editing.text, editing.anchor, editing.caret]).toEqual(["a\nd", 2, 2]);
        editing.undo();
        expect([editing.text, editing.anchor, editing.caret]).toEqual(["abcd", 1, 3]);
    });

    test("pasting several lines inserts them at the caret; a paste without line breaks behaves like a single-line field's", () => {
        const editing = editingOf("ab", 1, 1);
        editing.paste("1\r\n2");
        expect([editing.text, editing.caret]).toEqual(["a1\n2b", 4]);
        editing.paste("x\ty");
        expect([editing.text, editing.caret]).toEqual(["a1\n2xyb", 6]);
    });

    test("typed text still drops line breaks, and the length limit counts line feeds", () => {
        const editing = editingOf("ab", 2, 2);
        editing.insert("\n");
        expect(editing.text).toBe("ab");
        editing.maxLength = 4;
        editing.paste("\nxyz");
        expect(editing.text).toBe("ab\nx");
        expect(editing.insertLineBreak()).toBe(false);
    });
});
