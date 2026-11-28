import {describe, expect, test} from "../../testing/harness";
import {COLLAPSE_SELECTION, EXTEND_SELECTION, TextEditing} from "./textEditing";
import {UNLIMITED_LENGTH} from "./textLength";
import {MAX_UNDO_STEPS} from "./textEditHistory";

const GRINNING = "\u{1F600}";
const STEPS_PAST_CAP = 50;

function editing(text: string = ""): TextEditing {
    const model = new TextEditing();
    model.reset(text);
    return model;
}

function selection(model: TextEditing): [number, number] {
    return [model.anchor, model.caret];
}

function typed(model: TextEditing, text: string): void {
    for (const character of text) model.insert(character);
}

describe("TextEditing", () => {
    test("reset puts the caret at the end with no selection and no history", () => {
        const model = editing("hello");
        expect([model.text, model.length, model.caret, model.anchor, model.hasSelection, model.canUndo]).toEqual(["hello", 5, 5, 5, false, false]);
    });

    test("insert writes at the caret and replaces the selection", () => {
        const model = editing("held");
        model.moveLeft(COLLAPSE_SELECTION);
        expect(model.insert("l")).toBe(true);
        expect([model.text, model.caret]).toEqual(["helld", 4]);
        model.moveHome(COLLAPSE_SELECTION);
        model.moveRight(EXTEND_SELECTION);
        model.moveRight(EXTEND_SELECTION);
        model.insert("Y");
        expect([model.text, model.caret, model.hasSelection]).toEqual(["Ylld", 1, false]);
    });

    test("newlines and control characters are stripped from inserted text, and nothing left means no edit", () => {
        const model = editing("");
        expect(model.insert("a\nb\tc\u0007d\u009be ")).toBe(true);
        expect(model.text).toBe("abcde");
        expect(model.insert("\r\n")).toBe(false);
        expect([model.text, model.undoSteps]).toEqual(["abcde", 1]);
    });

    test("operations count code points, so a surrogate pair is one character that is never split", () => {
        const model = editing(`a${GRINNING}b`);
        expect([model.length, model.columns]).toEqual([3, 3]);
        model.moveLeft(COLLAPSE_SELECTION);
        model.moveLeft(EXTEND_SELECTION);
        expect(selection(model)).toEqual([2, 1]);
        model.moveRight(COLLAPSE_SELECTION);
        expect(model.backspace()).toBe(true);
        expect([model.text, model.caret]).toEqual(["ab", 1]);
        model.insert(GRINNING);
        model.moveLeft(COLLAPSE_SELECTION);
        expect(model.deleteForward()).toBe(true);
        expect(model.text).toBe("ab");
    });

    test("maxLength truncates inserts in code points, counting the selection as free room", () => {
        const model = editing("abc");
        model.maxLength = 5;
        expect(model.insert("defg")).toBe(true);
        expect(model.text).toBe("abcde");
        expect(model.insert("x")).toBe(false);
        model.moveLeft(COLLAPSE_SELECTION);
        model.moveLeft(EXTEND_SELECTION);
        model.moveLeft(EXTEND_SELECTION);
        model.insert("xyz");
        expect(model.text).toBe("abxye");
        const emoji = editing("");
        emoji.maxLength = 2;
        emoji.insert(`${GRINNING}${GRINNING}${GRINNING}`);
        expect([emoji.text, emoji.length]).toEqual([`${GRINNING}${GRINNING}`, 2]);
        emoji.maxLength = UNLIMITED_LENGTH;
        expect(emoji.insert(GRINNING)).toBe(true);
    });

    test("text longer than maxLength from a reset takes no more inserts", () => {
        const model = editing("abcdef");
        model.maxLength = 3;
        model.selectAll();
        expect(model.insert("x")).toBe(true);
        expect(model.text).toBe("x");
        model.reset("abcdef");
        expect(model.insert("y")).toBe(false);
    });

    test("backspace and delete remove one character, or the selection, and do nothing at the ends", () => {
        const model = editing("abc");
        expect(model.deleteForward()).toBe(false);
        expect(model.backspace()).toBe(true);
        expect(model.text).toBe("ab");
        model.moveHome(COLLAPSE_SELECTION);
        expect(model.backspace()).toBe(false);
        expect(model.deleteForward()).toBe(true);
        expect([model.text, model.caret]).toEqual(["b", 0]);
        const selected = editing("hello");
        selected.moveLeft(EXTEND_SELECTION);
        selected.moveLeft(EXTEND_SELECTION);
        expect(selected.deleteForward()).toBe(true);
        expect([selected.text, selected.caret]).toEqual(["hel", 3]);
    });

    test("left and right step one character, collapse a selection to its edge, and Shift extends from the anchor", () => {
        const model = editing("abcd");
        model.moveLeft(EXTEND_SELECTION);
        model.moveLeft(EXTEND_SELECTION);
        expect(selection(model)).toEqual([4, 2]);
        model.moveRight(EXTEND_SELECTION);
        expect(selection(model)).toEqual([4, 3]);
        model.moveLeft(COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([3, 3]);
        model.moveLeft(EXTEND_SELECTION);
        model.moveRight(COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([3, 3]);
        model.moveHome(EXTEND_SELECTION);
        expect(selection(model)).toEqual([3, 0]);
        model.moveEnd(COLLAPSE_SELECTION);
        model.moveRight(COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([4, 4]);
        model.moveHome(COLLAPSE_SELECTION);
        model.moveLeft(COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([0, 0]);
    });

    test("word jumps skip separators then a run of letters, digits and underscores", () => {
        const model = editing("foo bar_9, qux");
        const rightStops: number[] = [];
        model.moveHome(COLLAPSE_SELECTION);
        for (let i = 0; i < 4; i++) {
            model.moveWordRight(COLLAPSE_SELECTION);
            rightStops.push(model.caret);
        }
        expect(rightStops).toEqual([3, 9, 14, 14]);
        const leftStops: number[] = [];
        for (let i = 0; i < 4; i++) {
            model.moveWordLeft(COLLAPSE_SELECTION);
            leftStops.push(model.caret);
        }
        expect(leftStops).toEqual([11, 4, 0, 0]);
        model.moveEnd(COLLAPSE_SELECTION);
        model.moveWordLeft(EXTEND_SELECTION);
        expect(selection(model)).toEqual([14, 11]);
        expect(editing("héllo wörld").length).toBe(11);
        const unicode = editing("héllo wörld");
        unicode.moveHome(COLLAPSE_SELECTION);
        unicode.moveWordRight(COLLAPSE_SELECTION);
        expect(unicode.caret).toBe(5);
    });

    test("select all and select word at a column pick the run of one character class under the column", () => {
        const model = editing("one  two,,three");
        model.selectAll();
        expect(selection(model)).toEqual([0, 15]);
        model.selectWordAt(1.7);
        expect(selection(model)).toEqual([0, 3]);
        model.selectWordAt(3);
        expect(selection(model)).toEqual([3, 5]);
        model.selectWordAt(8.2);
        expect(selection(model)).toEqual([8, 10]);
        model.selectWordAt(40);
        expect(selection(model)).toEqual([10, 15]);
        model.selectWordAt(-2);
        expect(selection(model)).toEqual([0, 3]);
        const empty = editing("");
        empty.selectWordAt(3);
        expect(selection(empty)).toEqual([0, 0]);
    });

    test("placing the caret at a column takes the nearest boundary, clamped to the text, and can extend", () => {
        const model = editing("abcdef");
        model.placeCaretAt(1.4, COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([1, 1]);
        model.placeCaretAt(1.5, COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([2, 2]);
        model.placeCaretAt(4.2, EXTEND_SELECTION);
        expect(selection(model)).toEqual([2, 4]);
        model.placeCaretAt(-3, EXTEND_SELECTION);
        expect(selection(model)).toEqual([2, 0]);
        model.placeCaretAt(99, COLLAPSE_SELECTION);
        expect(selection(model)).toEqual([6, 6]);
        expect([model.caretColumn, model.anchorColumn]).toEqual([6, 6]);
    });

    test("consecutive single-character inserts coalesce into one undo step until the caret moves", () => {
        const model = editing("");
        typed(model, "abc");
        expect(model.undoSteps).toBe(1);
        model.moveLeft(COLLAPSE_SELECTION);
        typed(model, "xy");
        expect([model.text, model.undoSteps]).toEqual(["abxyc", 2]);
        expect(model.undo()).toBe(true);
        expect([model.text, model.caret]).toEqual(["abc", 2]);
        expect(model.undo()).toBe(true);
        expect([model.text, model.caret]).toEqual(["", 0]);
        expect(model.undo()).toBe(false);
    });

    test("consecutive backspaces coalesce, and so do deletes, but switching kinds starts a new step", () => {
        const model = editing("abcdef");
        model.backspace();
        model.backspace();
        expect([model.text, model.undoSteps]).toEqual(["abcd", 1]);
        model.moveHome(COLLAPSE_SELECTION);
        model.deleteForward();
        model.deleteForward();
        expect([model.text, model.undoSteps]).toEqual(["cd", 2]);
        model.insert("z");
        model.backspace();
        model.deleteForward();
        expect([model.text, model.undoSteps]).toEqual(["d", 5]);
        model.undo();
        model.undo();
        model.undo();
        expect(model.text).toBe("cd");
        model.undo();
        expect(model.text).toBe("abcd");
    });

    test("a multi-character insert is its own step and a selection edit starts a new one", () => {
        const model = editing("");
        typed(model, "ab");
        model.insert("cd");
        model.insert("e");
        expect(model.undoSteps).toBe(3);
        model.selectAll();
        model.backspace();
        model.backspace();
        expect(model.undoSteps).toBe(4);
        model.undo();
        expect([model.text, model.anchor, model.caret]).toEqual(["abcde", 0, 5]);
    });

    test("redo replays undone steps and a new edit clears it", () => {
        const model = editing("");
        model.insert("one");
        model.insert(" two");
        model.undo();
        model.undo();
        expect([model.text, model.canRedo]).toEqual(["", true]);
        expect(model.redo()).toBe(true);
        expect([model.text, model.caret]).toEqual(["one", 3]);
        model.insert("!");
        expect([model.canRedo, model.redo()]).toEqual([false, false]);
        model.undo();
        model.redo();
        expect(model.text).toBe("one!");
    });

    test("history keeps the newest steps up to its cap", () => {
        const model = editing("");
        for (let i = 0; i < MAX_UNDO_STEPS + STEPS_PAST_CAP; i++) model.insert("ab");
        expect(model.undoSteps).toBe(MAX_UNDO_STEPS);
        while (model.undo()) {
        }
        expect(model.length).toBe(STEPS_PAST_CAP * 2);
    });

    test("revertTo is an undoable edit to new text, and reports no edit when the text already matches", () => {
        const model = editing("draft");
        expect(model.revertTo("draft")).toBe(false);
        model.moveHome(COLLAPSE_SELECTION);
        expect(model.revertTo("final")).toBe(true);
        expect([model.text, model.caret, model.anchor]).toEqual(["final", 5, 5]);
        model.undo();
        expect([model.text, model.caret]).toEqual(["draft", 0]);
    });

    test("reset clears history and collapse drops the selection and ends a typing run", () => {
        const model = editing("");
        typed(model, "ab");
        model.reset("new");
        expect([model.canUndo, model.canRedo, model.caret]).toEqual([false, false, 3]);
        model.selectAll();
        model.collapse();
        expect(selection(model)).toEqual([3, 3]);
        typed(model, "x");
        model.collapse();
        typed(model, "y");
        expect(model.undoSteps).toBe(2);
    });
});
