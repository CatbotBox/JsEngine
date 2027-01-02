import {TextColor} from "../../rendering/textColor";
import type {UiContentBox} from "../node/uiContentBox";
import type {UiDrawList} from "../node/uiDrawList";
import {NO_UI_STATE, UI_STATE_FOCUSED} from "../node/uiState";
import {measuresColumns} from "../text/textMetrics";
import type {UiTextField} from "../textField/uiTextField";
import type {CodeEditing, CodeRange} from "./codeEditing";
import {columnsOf} from "./codeLayout";
import type {CodeLayout} from "./codeLayout";
import {CodeTokenKind} from "./codeTokens";
import {CodeMarkKind, NO_CODE_MARKS} from "./uiCodeArea";
import type {CodeAreaColors, CodeMark, UiCodeArea} from "./uiCodeArea";
import type {UiCodeAreaState} from "./uiCodeAreaState";

const GUTTER_MARGIN_COLUMNS = 2;
const LEAST_GUTTER_DIGITS = 3;
const SPACE = 0x20, TAB = 0x09;
const LINE_ROWS = 1;
export const MESSAGE_GAP_COLUMNS = 3;
const UNDERLINE_TOP = 0.9, UNDERLINE_ROWS = 0.1;

export function gutterColumns(lineCount: number): number {
    return Math.max(LEAST_GUTTER_DIGITS, String(lineCount).length) + GUTTER_MARGIN_COLUMNS;
}

class LinePainter {
    public constructor(private readonly list: UiDrawList, private readonly codePoints: readonly number[], private readonly left: number, private readonly firstColumn: number, private readonly endColumn: number) {
    }

    public columnOf(lineStart: number, index: number): number {
        let column = 0;
        for (let at = lineStart; at < index; at++) column += columnsOf(this.codePoints[at]);
        return column;
    }

    public run(start: number, end: number, column: number, top: number, color: TextColor): number {
        let passed = column, opened = false;
        for (let at = start; at < end; at++) {
            const codePoint = this.codePoints[at];
            if (passed >= this.endColumn) return passed;
            if (codePoint === SPACE || codePoint === TAB || passed < this.firstColumn) opened = false;
            else {
                if (!opened) this.list.beginText(this.left + passed, top, color);
                opened = true;
                this.list.addGlyph(codePoint, columnsOf(codePoint));
            }
            passed += columnsOf(codePoint);
        }
        return passed;
    }

    public fill(lineStart: number, lineEnd: number, {start, end}: CodeRange, top: number, color: TextColor): void {
        if (TextColor.isDefault(color) || start > lineEnd || end <= lineStart && end !== start) return;
        const from = Math.max(this.firstColumn, this.columnOf(lineStart, Math.max(start, lineStart))), to = this.columnOf(lineStart, Math.min(end, lineEnd)) + (end > lineEnd ? 1 : 0);
        if (to > from) this.list.fillRect(this.left + from, top, to - from, LINE_ROWS, color);
    }

    public words(text: string, column: number, top: number, color: TextColor): void {
        const hidden = Math.max(0, Math.ceil(this.firstColumn - column)), shown = [...text].slice(hidden);
        if (shown.length === 0) return;
        this.list.beginText(this.left + column + hidden, top, color);
        for (const letter of shown) this.list.addGlyph(letter.codePointAt(0)!, 1);
    }
}

function markEnd(codePoints: readonly number[], start: number, lineEnd: number): number {
    let end = start;
    while (end < lineEnd && /[\p{L}\p{N}_$]/u.test(String.fromCodePoint(codePoints[end]))) end++;
    return Math.max(end, Math.min(start + 1, lineEnd));
}

function markColor(kind: CodeMarkKind, colors: CodeAreaColors): TextColor {
    return kind === CodeMarkKind.Error ? colors.error : colors.warning;
}

function drawMark(list: UiDrawList, painter: LinePainter, codePoints: readonly number[], layout: CodeLayout, {line, column, kind}: CodeMark, left: number, top: number, colors: CodeAreaColors, shownLeft: number): void {
    const start = layout.startOf(line), end = layout.endOf(line), from = Math.min(start + column, end), color = markColor(kind, colors);
    const to = markEnd(codePoints, from, end), fromColumn = painter.columnOf(start, from), toColumn = Math.max(painter.columnOf(start, to), fromColumn + 1);
    if (measuresColumns(list.textMetrics)) painter.run(from, to, fromColumn, top, color);
    else if (fromColumn >= shownLeft) list.fillRect(left + fromColumn, top + UNDERLINE_TOP, toColumn - fromColumn, UNDERLINE_ROWS, color);
}

export function emitCodeArea(list: UiDrawList, area: Readonly<UiCodeArea>, field: Readonly<UiTextField>, editing: CodeEditing, state: UiCodeAreaState, stateBits: number, content: UiContentBox): void {
    const {layout} = state, {codePoints} = editing, {colors} = area, gutter = gutterColumns(layout.lineCount), left = content.left + gutter, painter = new LinePainter(list, codePoints, left, state.shownLeft, state.shownLeft + state.shownColumns);
    const focused = (stateBits & UI_STATE_FOCUSED) !== NO_UI_STATE, caretLine = layout.lineOf(editing.caret), last = Math.min(layout.lineCount, state.firstShownLine + state.shownLines);
    const selection: CodeRange = {start: editing.selectionStart, end: editing.selectionEnd}, marksByLine = new Map<number, CodeMark[]>();
    for (const mark of area.marks) marksByLine.set(mark.line, [...marksByLine.get(mark.line) ?? [], mark]);
    for (let line = state.firstShownLine; line < last; line++) {
        const start = layout.startOf(line), end = layout.endOf(line), top = content.top + line;
        if (line === caretLine && focused && !editing.hasSelection && !TextColor.isDefault(colors.caretLine)) list.fillRect(content.left + state.shownLeft, top, gutter + state.shownColumns, LINE_ROWS, colors.caretLine);
        for (const match of state.matches) if (match.start <= end && match.end > start) painter.fill(start, end, match, top, colors.match);
        if (editing.hasSelection && selection.start <= end && selection.end >= start) painter.fill(start, end, selection, top, field.selectionBackground);
        for (const bracket of state.brackets) if (bracket.start >= start && bracket.start < end) painter.fill(start, end, bracket, top, colors.bracket);
        let column = 0, painted = start;
        layout.tokensOf(line, (from, to, kind) => {
            column = painter.run(painted, from, column, top, colors.tokens[CodeTokenKind.Plain]);
            column = painter.run(from, to, column, top, colors.tokens[kind]);
            painted = to;
        });
        painter.run(painted, end, column, top, colors.tokens[CodeTokenKind.Plain]);
        const marks = marksByLine.get(line) ?? NO_CODE_MARKS;
        for (const mark of marks) drawMark(list, painter, codePoints, layout, mark, left, top, colors, state.shownLeft);
        if (marks.length > 0) painter.words(marks[0].message, painter.columnOf(start, end) + MESSAGE_GAP_COLUMNS, top, markColor(marks[0].kind, colors));
        if (focused && line === caretLine) list.caret(left + painter.columnOf(start, editing.caret), top, field.caretColor);
        const number = String(line + 1);
        list.beginText(content.left + state.shownLeft + gutter - GUTTER_MARGIN_COLUMNS - number.length, top, marks.length > 0 ? markColor(marks[0].kind, colors) : line === caretLine ? colors.tokens[CodeTokenKind.Plain] : colors.gutter);
        for (const digit of number) list.addGlyph(digit.codePointAt(0)!, 1);
    }
}
