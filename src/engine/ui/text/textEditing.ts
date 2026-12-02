import {boundaryNearColumn, columnsBefore, glyphIndexAtColumn, insertableCodePoints, replaceCodePoints, storeCodePoints} from "./codePoints";
import {classRunEnd, classRunStart, wordEndAfter, wordStartBefore} from "./textBoundaries";
import {BACKSPACE_RUN, DELETE_RUN, NO_RUN, TextEditHistory, TextSnapshot, TYPING_RUN} from "./textEditHistory";
import {UNLIMITED_LENGTH} from "./textLength";

export const EXTEND_SELECTION = true;
export const COLLAPSE_SELECTION = false;

const SINGLE_CODE_POINT = 1;

export class TextEditing {
    public maxLength = UNLIMITED_LENGTH;
    private readonly _codePoints: number[] = [];
    private readonly _history = new TextEditHistory();
    private _caret = 0;
    private _anchor = 0;
    private _text = "";
    private _textStale = false;

    public get text(): string {
        if (!this._textStale) return this._text;
        let text = "";
        for (const codePoint of this._codePoints) text += String.fromCodePoint(codePoint);
        this._text = text;
        this._textStale = false;
        return text;
    }

    public get length(): number {
        return this._codePoints.length;
    }

    public get caret(): number {
        return this._caret;
    }

    public get anchor(): number {
        return this._anchor;
    }

    public get selectionStart(): number {
        return Math.min(this._caret, this._anchor);
    }

    public get selectionEnd(): number {
        return Math.max(this._caret, this._anchor);
    }

    public get hasSelection(): boolean {
        return this._caret !== this._anchor;
    }

    public get selectedText(): string {
        let selected = "";
        for (let i = this.selectionStart; i < this.selectionEnd; i++) selected += String.fromCodePoint(this._codePoints[i]);
        return selected;
    }

    public get caretColumn(): number {
        return columnsBefore(this._codePoints, this._caret);
    }

    public get anchorColumn(): number {
        return columnsBefore(this._codePoints, this._anchor);
    }

    public get columns(): number {
        return columnsBefore(this._codePoints, this._codePoints.length);
    }

    public get canUndo(): boolean {
        return this._history.canUndo;
    }

    public get canRedo(): boolean {
        return this._history.canRedo;
    }

    public get undoSteps(): number {
        return this._history.undoSteps;
    }

    public reset(text: string): void {
        this.replaceText(text);
        this._caret = this._anchor = this._codePoints.length;
        this._history.clear();
    }

    public insert(text: string): boolean {
        return this.insertWithRun(text, TYPING_RUN);
    }

    public paste(text: string): boolean {
        return this.insertWithRun(text, NO_RUN);
    }

    public deleteSelection(): boolean {
        if (!this.hasSelection) return false;
        const start = this.selectionStart;
        this.recordEdit(NO_RUN);
        this._codePoints.splice(start, this.selectionEnd - start);
        this.editedTo(start);
        return true;
    }

    public backspace(): boolean {
        if (this.hasSelection) return this.deleteSelection();
        if (this._caret === 0) return false;
        this.recordEdit(BACKSPACE_RUN);
        this._codePoints.splice(this._caret - 1, SINGLE_CODE_POINT);
        this.editedTo(this._caret - 1);
        return true;
    }

    public deleteForward(): boolean {
        if (this.hasSelection) return this.deleteSelection();
        if (this._caret === this._codePoints.length) return false;
        this.recordEdit(DELETE_RUN);
        this._codePoints.splice(this._caret, SINGLE_CODE_POINT);
        this.editedTo(this._caret);
        return true;
    }

    public revertTo(text: string): boolean {
        if (text === this.text) return false;
        this.recordEdit(NO_RUN);
        this.replaceText(text);
        this._caret = this._anchor = this._codePoints.length;
        return true;
    }

    public moveLeft(extend: boolean): void {
        if (this.hasSelection && !extend) this.moveTo(this.selectionStart, extend);
        else this.moveTo(Math.max(0, this._caret - 1), extend);
    }

    public moveRight(extend: boolean): void {
        if (this.hasSelection && !extend) this.moveTo(this.selectionEnd, extend);
        else this.moveTo(Math.min(this._codePoints.length, this._caret + 1), extend);
    }

    public moveWordLeft(extend: boolean): void {
        this.moveTo(wordStartBefore(this._codePoints, this._caret), extend);
    }

    public moveWordRight(extend: boolean): void {
        this.moveTo(wordEndAfter(this._codePoints, this._caret), extend);
    }

    public moveHome(extend: boolean): void {
        this.moveTo(0, extend);
    }

    public moveEnd(extend: boolean): void {
        this.moveTo(this._codePoints.length, extend);
    }

    public selectAll(): void {
        this._anchor = 0;
        this._caret = this._codePoints.length;
        this._history.endRun();
    }

    public collapse(): void {
        this._anchor = this._caret;
        this._history.endRun();
    }

    public placeCaretAt(column: number, extend: boolean): void {
        this.moveTo(boundaryNearColumn(this._codePoints, column), extend);
    }

    public selectWordAt(column: number): void {
        if (this._codePoints.length === 0) {
            this.moveTo(0, COLLAPSE_SELECTION);
            return;
        }
        const index = glyphIndexAtColumn(this._codePoints, column);
        this._anchor = classRunStart(this._codePoints, index);
        this._caret = classRunEnd(this._codePoints, index);
        this._history.endRun();
    }

    public undo(): boolean {
        if (!this._history.canUndo) return false;
        this.restore(this._history.undo(this.snapshot())!);
        return true;
    }

    public redo(): boolean {
        if (!this._history.canRedo) return false;
        this.restore(this._history.redo(this.snapshot())!);
        return true;
    }

    private insertWithRun(text: string, singleCodePointRun: number): boolean {
        const inserted = insertableCodePoints(text);
        const start = this.selectionStart, removed = this.selectionEnd - start;
        const room = this.maxLength <= UNLIMITED_LENGTH ? inserted.length : this.maxLength - (this._codePoints.length - removed);
        const count = Math.max(0, Math.min(inserted.length, room));
        if (count === 0) return false;
        this.recordEdit(count === SINGLE_CODE_POINT ? singleCodePointRun : NO_RUN);
        inserted.length = count;
        replaceCodePoints(this._codePoints, start, removed, inserted);
        this.editedTo(start + count);
        return true;
    }

    private recordEdit(run: number): void {
        if (!this._history.continues(run)) this._history.push(this.snapshot(), run);
    }

    private editedTo(caret: number): void {
        this._caret = this._anchor = caret;
        this._textStale = true;
    }

    private moveTo(index: number, extend: boolean): void {
        this._caret = index;
        if (!extend) this._anchor = index;
        this._history.endRun();
    }

    private snapshot(): TextSnapshot {
        return new TextSnapshot(this.text, this._caret, this._anchor);
    }

    private restore(snapshot: TextSnapshot): void {
        this.replaceText(snapshot.text);
        this._caret = snapshot.caret;
        this._anchor = snapshot.anchor;
    }

    private replaceText(text: string): void {
        storeCodePoints(text, this._codePoints);
        this._text = text;
        this._textStale = false;
    }
}

