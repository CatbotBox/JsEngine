import {describe, expect, test} from "../../testing/harness";
import {CodeEditing} from "./codeEditing";

function editingOf(text: string, caret: number): CodeEditing {
    const editing = new CodeEditing();
    editing.reset(text);
    editing.placeCaretAt(caret, false);
    return editing;
}

describe("CodeEditing", () => {
    test("a closing bracket typed on an indented empty line moves out one step", () => {
        const editing = editingOf("{\n        ", 10);
        editing.insert("}");
        expect(editing.text).toBe("{\n    }");
    });

    test("pasted text keeps its tabs and gets plain line breaks", () => {
        const editing = editingOf("", 0);
        editing.paste("a\r\n\tb\rc");
        expect(editing.text).toBe("a\n\tb\nc");
    });

    test("a selection that ends at the start of a line leaves that line alone", () => {
        const editing = editingOf("a\nb\nc", 0);
        editing.select({start: 0, end: 4});
        editing.indent();
        expect(editing.text).toBe("    a\n    b\nc");
        editing.outdent();
        expect(editing.text).toBe("a\nb\nc");
    });

    test("commented lines line up, and empty ones stay empty", () => {
        const editing = editingOf("  a\n\n    b", 0);
        editing.selectAll();
        editing.toggleLineComment("//");
        expect(editing.text).toBe("  // a\n\n  //   b");
        editing.toggleLineComment("//");
        expect(editing.text).toBe("  a\n\n    b");
    });

    for (const [name, lineCount, line] of [["200,000 characters", 2_000, "x".repeat(99)], ["200,000 lines", 200_000, "x"]] as const) test(`a selection of ${name} is indented, outdented and commented`, () => {
        const text = Array<string>(lineCount).fill(line).join("\n"), editing = editingOf(text, 0);
        const changed = (start: string): string => text.split("\n").map(each => start + each).join("\n");
        editing.selectAll();
        editing.indent();
        expect(editing.text === changed("    ")).toBe(true);
        editing.outdent();
        expect(editing.text === text).toBe(true);
        editing.toggleLineComment("//");
        expect(editing.text === changed("// ")).toBe(true);
        editing.toggleLineComment("//");
        expect(editing.text === text).toBe(true);
    });

    test("every command is one step to undo", () => {
        const editing = editingOf("a {", 3);
        editing.insertLineBreak();
        editing.undo();
        expect(editing.text).toBe("a {");
    });

    test("Home goes to the first letter, then to the start of the line", () => {
        const editing = editingOf("    a", 5);
        editing.moveToIndentOrLineStart(false);
        expect(editing.caret).toBe(4);
        editing.moveToIndentOrLineStart(false);
        expect(editing.caret).toBe(0);
    });
});
