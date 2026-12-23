import {colouredCode} from "./codeColours";
import type {CodeColour, CodePiece} from "./codeColours";

const TAB = /\t/g;
const TAB_SPACES = "    ";
const LINE_BREAK = "\n";
const CONTINUATION_COLUMNS = 4;
const MOST_INDENT_PART = 0.4;
const LEAST_GOOD_LINE_PART = 0.45;
const LEAST_LINE_PART = 0.3;
const HANGING_COLUMNS = 1;
const SPACE_OR_OPENING = /[\s([{]/;
const END_OF_NAME = /[\p{L}\p{N}_)\]]/u;
const MEMBER_START = /^\.[\p{L}_]/u;
const PUNCTUATION = /[,;(){}[\]./=&|>-]/;
const HANGING_END = /^[;,)]$/;
const INDENT = /^ */;

function linesOf(pieces: readonly CodePiece[]): readonly (readonly CodePiece[])[] {
    const lines: CodePiece[][] = [[]];
    for (const {text, colour} of pieces) {
        text.split(LINE_BREAK).forEach((part, index) => {
            if (index > 0) lines.push([]);
            if (part !== "") lines[lines.length - 1].push({text: part, colour});
        });
    }
    return lines;
}

function breaksWellAt(text: string, at: number): boolean {
    return SPACE_OR_OPENING.test(text[at - 1]) || END_OF_NAME.test(text[at - 1]) && MEMBER_START.test(text.slice(at, at + 2));
}

function breakColumn(text: string, start: number, columns: number): number {
    const farthest = start + columns;
    if (farthest + HANGING_COLUMNS === text.length && HANGING_END.test(text[farthest])) return text.length;
    for (let at = farthest; at > start + columns * LEAST_GOOD_LINE_PART; at--) if (breaksWellAt(text, at)) return at;
    for (let at = farthest; at > start + columns * LEAST_LINE_PART; at--) if (PUNCTUATION.test(text[at - 1])) return at;
    for (let at = farthest; at > start; at--) if (breaksWellAt(text, at) && text.slice(start, at).trim() !== "") return at;
    return farthest;
}

function sliceOf(pieces: readonly CodePiece[], start: number, end: number): readonly CodePiece[] {
    let at = 0;
    return pieces.flatMap(({text, colour}) => {
        const from = Math.max(0, start - at), to = Math.min(text.length, end - at);
        at += text.length;
        return from < to ? [{text: text.slice(from, to), colour}] : [];
    });
}

function wrappedLine(pieces: readonly CodePiece[], columns: number): readonly (readonly CodePiece[])[] {
    const text = pieces.map(piece => piece.text).join("");
    if (text.length <= columns) return [pieces];
    const indent = Math.min(INDENT.exec(text)![0].length + CONTINUATION_COLUMNS, Math.floor(columns * MOST_INDENT_PART));
    const lines: (readonly CodePiece[])[] = [];
    for (let start = 0; start < text.length;) {
        const room = start === 0 ? columns : columns - indent;
        const end = text.length - start <= room ? text.length : breakColumn(text, start, room);
        const slice = sliceOf(pieces, start, end);
        lines.push(start === 0 ? slice : [{text: " ".repeat(indent)}, ...slice]);
        start = end;
        while (start < text.length && text[start] === " ") start++;
    }
    return lines;
}

export interface CodeSpan {
    readonly text: string;
    readonly colour: CodeColour | undefined;
}

export function codeSpansOf(language: string, code: string, columns: number): readonly CodeSpan[] {
    const lines = linesOf(colouredCode(language, code.replace(TAB, TAB_SPACES))).flatMap(line => wrappedLine(line, columns));
    const spans: {text: string, colour: CodeColour | undefined}[] = [];
    lines.forEach((line, index) => {
        const pieces = index < lines.length - 1 ? [...line, {text: LINE_BREAK, colour: undefined}] : line;
        for (const {text, colour} of pieces) {
            const last = spans[spans.length - 1];
            if (last !== undefined && last.colour === colour) last.text += text;
            else spans.push({text, colour});
        }
    });
    return spans;
}
