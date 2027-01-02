import {codeUnitLength} from "../text/codePoints";
import {LINE_FEED, lineEndOf, lineOfIndex} from "../textArea/textAreaLines";
import type {CodeLanguage, CodeLineState, CodeTokenSink} from "./codeTokens";

export interface CodePlace {
    readonly line: number;
    readonly column: number;
}

export const TAB_COLUMNS = 4;

const TAB = 0x09;
const ONE_COLUMN = 1;

export function columnsOf(codePoint: number): number {
    return codePoint === TAB ? TAB_COLUMNS : ONE_COLUMN;
}

export class CodeLayout {
    public readonly lineStarts: number[] = [];
    public widestColumns = 0;
    public version = 0;
    private codePoints: readonly number[] = [];
    private text: string | undefined;
    private language: CodeLanguage | undefined;
    private readonly states: CodeLineState[] = [];
    private readUntil = 0;

    public get lineCount(): number {
        return this.lineStarts.length;
    }

    public follow(text: string, codePoints: readonly number[], language: CodeLanguage | undefined): void {
        if (text === this.text && language === this.language) return;
        const sameBefore = language === this.language ? this.unchangedLines(codePoints) : 0;
        this.text = text;
        this.codePoints = codePoints;
        this.language = language;
        this.version++;
        this.readUntil = Math.min(this.readUntil, sameBefore);
        this.measure();
    }

    public lineOf(index: number): number {
        return lineOfIndex(this.lineStarts, index);
    }

    public startOf(line: number): number {
        return this.lineStarts[line];
    }

    public endOf(line: number): number {
        return lineEndOf(this.codePoints, this.lineStarts, line);
    }

    public placeOf(index: number): CodePlace {
        const line = this.lineOf(index);
        let column = 0;
        for (let at = this.lineStarts[line]; at < index; at++) column += columnsOf(this.codePoints[at]);
        return {line, column};
    }

    public indexAt(line: number, column: number): number {
        const shown = Math.max(0, Math.min(line, this.lineCount - 1)), end = this.endOf(shown);
        let at = this.lineStarts[shown], passed = 0;
        while (at < end && passed + columnsOf(this.codePoints[at]) / 2 <= column) passed += columnsOf(this.codePoints[at++]);
        return at;
    }

    public tokensOf(line: number, sink: CodeTokenSink): void {
        const {language} = this;
        if (language !== undefined) language.readLine(this.codePoints, this.lineStarts[line], this.endOf(line), this.stateAt(line, language), sink);
    }

    private stateAt(line: number, language: CodeLanguage): CodeLineState {
        if (this.states.length === 0) this.states.push(language.start);
        while (this.readUntil < line) {
            const read = this.readUntil++;
            this.states[this.readUntil] = language.readLine(this.codePoints, this.lineStarts[read], this.endOf(read), this.states[read]);
        }
        return this.states[line];
    }

    private measure(): void {
        const {codePoints, lineStarts} = this;
        let widest = 0, columns = 0;
        lineStarts.length = 0;
        lineStarts.push(0);
        for (let at = 0; at < codePoints.length; at++) {
            const codePoint = codePoints[at];
            if (codePoint !== LINE_FEED) {
                columns += columnsOf(codePoint);
                continue;
            }
            lineStarts.push(at + 1);
            if (columns > widest) widest = columns;
            columns = 0;
        }
        this.widestColumns = Math.max(widest, columns);
    }

    private unchangedLines(codePoints: readonly number[]): number {
        const before = this.text;
        if (before === undefined) return 0;
        let line = 0;
        for (let at = 0, unit = 0; unit < before.length; at++) {
            const codePoint = before.codePointAt(unit)!;
            if (codePoint !== codePoints[at]) return line;
            if (codePoint === LINE_FEED) line++;
            unit += codeUnitLength(codePoint);
        }
        return line;
    }
}
