import {replaceCodePoints, storeCodePoints, textOfCodePoints} from "../text/codePoints";
import {COLLAPSE_SELECTION, EXTEND_SELECTION} from "../text/textEditing";
import {NO_RUN} from "../text/textEditHistory";
import {MultiLineTextEditing} from "../textArea/multiLineTextEditing";
import {LINE_FEED} from "../textArea/textAreaLines";

export interface CodeRange {
    readonly start: number;
    readonly end: number;
}

const INDENT_COLUMNS = 4;
const SPACE = 0x20, TAB = 0x09;
const OPENING = "([{", CLOSING = ")]}";
const ANY_LINE_BREAK = /\r\n?/g;
const OTHER_CONTROL_CHARACTERS = /[\u0000-\u0008\u000b-\u001f\u007f]/g;

function codePointsOf(text: string): number[] {
    const codePoints: number[] = [];
    storeCodePoints(text, codePoints);
    return codePoints;
}

function isBlank(codePoint: number): boolean {
    return codePoint === SPACE || codePoint === TAB;
}

function spaces(count: number): string {
    return " ".repeat(count);
}

export class CodeEditing extends MultiLineTextEditing {
    public override ownsLayout = true;

    public override insert(text: string): boolean {
        const closes = text.length === 1 && CLOSING.includes(text) && !this.hasSelection, start = this.lineStartAt(this.caret);
        if (closes && this.caret > start && this.indentEndOf(start) >= this.caret) this.placeCaretAt(Math.max(start, this.caret - INDENT_COLUMNS), EXTEND_SELECTION);
        return super.insert(text);
    }

    public override paste(text: string): boolean {
        return this.replaceSelection(codePointsOf(text.replace(ANY_LINE_BREAK, "\n").replace(OTHER_CONTROL_CHARACTERS, "")));
    }

    public override insertLineBreak(): boolean {
        const {codePoints, selectionStart, selectionEnd} = this, lineStart = this.lineStartAt(selectionStart);
        const indent = Math.min(this.indentEndOf(lineStart), selectionStart) - lineStart, opening = OPENING.indexOf(String.fromCodePoint(codePoints[selectionStart - 1] ?? LINE_FEED));
        const kept = this.textBetween(lineStart, lineStart + indent), inner = opening < 0 ? kept : kept + spaces(INDENT_COLUMNS);
        const closes = opening >= 0 && codePoints[selectionEnd] === CLOSING.codePointAt(opening);
        const inserted = this.replaceSelection(codePointsOf(`\n${inner}${closes ? `\n${kept}` : ""}`));
        if (closes) this.placeCaretAt(this.caret - kept.length - 1, COLLAPSE_SELECTION);
        return inserted;
    }

    public indent(): boolean {
        if (!this.selectsSeveralLines()) return this.replaceSelection(codePointsOf(spaces(INDENT_COLUMNS - (this.selectionStart - this.lineStartAt(this.selectionStart)) % INDENT_COLUMNS)));
        return this.changeSelectedLines(line => line.length === 0 ? line : spaces(INDENT_COLUMNS) + line);
    }

    public outdent(): boolean {
        return this.changeSelectedLines(line => line.startsWith("\t") ? line.slice(1) : line.slice(Math.min(INDENT_COLUMNS, line.length - line.trimStart().length)));
    }

    public toggleLineComment(mark: string): boolean {
        const lines = this.selectedLines().filter(line => line.trim().length > 0), commented = lines.length > 0 && lines.every(line => line.trimStart().startsWith(mark));
        const column = lines.reduce((least, line) => Math.min(least, line.length - line.trimStart().length), Number.POSITIVE_INFINITY);
        return this.changeSelectedLines(line => {
            if (line.trim().length === 0) return line;
            if (!commented) return `${line.slice(0, column)}${mark} ${line.slice(column)}`;
            const at = line.indexOf(mark), after = at + mark.length;
            return line.slice(0, at) + line.slice(line[after] === " " ? after + 1 : after);
        });
    }

    public replaceRanges(ranges: readonly CodeRange[], replacement: string): boolean {
        if (ranges.length === 0) return false;
        const inserted = codePointsOf(replacement), last = ranges[ranges.length - 1];
        this.recordEdit(NO_RUN);
        for (const {start, end} of [...ranges].reverse()) replaceCodePoints(this._codePoints, start, end - start, inserted);
        this.editedTo(last.end + ranges.reduce((change, {start, end}) => change + inserted.length - (end - start), 0));
        return true;
    }

    public select({start, end}: CodeRange): void {
        this.placeCaretAt(start, COLLAPSE_SELECTION);
        this.placeCaretAt(end, EXTEND_SELECTION);
    }

    public moveToIndentOrLineStart(extend: boolean): void {
        const start = this.lineStartAt(this.caret), indentEnd = this.indentEndOf(start);
        this.placeCaretAt(this.caret === indentEnd ? start : indentEnd, extend);
    }

    private selectsSeveralLines(): boolean {
        return this.hasSelection && this.lineStartAt(this.selectionStart) !== this.lineStartAt(this.selectionEnd);
    }

    private lineStartAt(index: number): number {
        let start = index;
        while (start > 0 && this.codePoints[start - 1] !== LINE_FEED) start--;
        return start;
    }

    private lineEndAt(index: number): number {
        let end = index;
        while (end < this.length && this.codePoints[end] !== LINE_FEED) end++;
        return end;
    }

    private indentEndOf(lineStart: number): number {
        let end = lineStart;
        while (end < this.length && isBlank(this.codePoints[end])) end++;
        return end;
    }

    private textBetween(start: number, end: number): string {
        return textOfCodePoints(this.codePoints, start, end);
    }

    private touchedLines(): CodeRange {
        const {selectionStart, selectionEnd} = this, endsBeforeLine = this.selectsSeveralLines() && this.lineStartAt(selectionEnd) === selectionEnd;
        return {start: this.lineStartAt(selectionStart), end: this.lineEndAt(endsBeforeLine ? selectionEnd - 1 : selectionEnd)};
    }

    private selectedLines(): string[] {
        const {start, end} = this.touchedLines();
        return this.textBetween(start, end).split("\n");
    }

    private changeSelectedLines(change: (line: string) => string): boolean {
        const {start, end} = this.touchedLines(), before = this.selectedLines(), after = before.map(change), replacement = codePointsOf(after.join("\n"));
        if (after.every((line, index) => line === before[index])) return false;
        const {anchor, caret} = this, selected = this.hasSelection, firstChange = after[0].length - before[0].length;
        this.recordEdit(NO_RUN);
        replaceCodePoints(this._codePoints, start, end - start, replacement);
        this.editedTo(Math.max(start, caret + firstChange));
        if (!selected) return true;
        const newEnd = start + replacement.length, forwards = anchor <= caret;
        this.placeCaretAt(forwards ? start : newEnd, COLLAPSE_SELECTION);
        this.placeCaretAt(forwards ? newEnd : start, EXTEND_SELECTION);
        return true;
    }
}
