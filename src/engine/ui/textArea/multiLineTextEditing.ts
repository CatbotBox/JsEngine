import {replaceCodePoints, storeCodePoints} from "../text/codePoints";
import {isControlCodePoint} from "../text/textBoundaries";
import {COLLAPSE_SELECTION, TextEditing} from "../text/textEditing";
import {UNLIMITED_LENGTH} from "../text/textLength";
import {LINE_FEED} from "./textAreaLines";

const CARRIAGE_RETURN = 0x0d;
const LINE_BREAK_PATTERN = /[\r\n]/;

export function lineBreakableCodePoints(text: string): number[] {
    const codePoints: number[] = [];
    storeCodePoints(text, codePoints);
    const kept: number[] = [];
    for (let i = 0; i < codePoints.length; i++) {
        const codePoint = codePoints[i];
        if (codePoint === CARRIAGE_RETURN) {
            kept.push(LINE_FEED);
            if (codePoints[i + 1] === LINE_FEED) i++;
        } else if (codePoint === LINE_FEED || !isControlCodePoint(codePoint)) {
            kept.push(codePoint);
        }
    }
    return kept;
}

function textOf(codePoints: readonly number[]): string {
    let text = "";
    for (const codePoint of codePoints) text += String.fromCodePoint(codePoint);
    return text;
}

export class MultiLineTextEditing extends TextEditing {
    public override paste(text: string): boolean {
        return LINE_BREAK_PATTERN.test(text) ? this.replaceSelection(lineBreakableCodePoints(text)) : super.paste(text);
    }

    public insertLineBreak(): boolean {
        return this.replaceSelection([LINE_FEED]);
    }

    private replaceSelection(inserted: number[]): boolean {
        const start = this.selectionStart, removed = this.selectionEnd - start;
        const room = this.maxLength <= UNLIMITED_LENGTH ? inserted.length : this.maxLength - (this.length - removed);
        const count = Math.max(0, Math.min(inserted.length, room));
        if (count === 0) return false;
        inserted.length = count;
        const codePoints = [...this.codePoints];
        replaceCodePoints(codePoints, start, removed, inserted);
        this.revertTo(textOf(codePoints));
        this.placeCaretAt(start + count, COLLAPSE_SELECTION);
        return true;
    }
}
