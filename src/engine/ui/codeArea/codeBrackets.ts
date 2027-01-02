import type {CodeRange} from "./codeEditing";
import type {CodeLayout} from "./codeLayout";
import {CodeTokenKind} from "./codeTokens";

const PAIRS = ["()", "[]", "{}"].map(pair => ({open: pair.codePointAt(0)!, close: pair.codePointAt(1)!}));
const MOST_LINES_SEARCHED = 2_000;
const NONE: readonly CodeRange[] = [];

interface Bracket {
    readonly index: number;
    readonly own: number;
    readonly other: number;
    readonly step: 1 | -1;
}

function bracketAt(codePoints: readonly number[], index: number): Bracket | undefined {
    for (const {open, close} of PAIRS) {
        if (codePoints[index] === open) return {index, own: open, other: close, step: 1};
        if (codePoints[index] === close) return {index, own: close, other: open, step: -1};
    }
    return undefined;
}

function plainOn(layout: CodeLayout, line: number, hasLanguage: boolean): (index: number) => boolean {
    if (!hasLanguage) return () => true;
    const texts: CodeRange[] = [];
    layout.tokensOf(line, (start, end, kind) => {
        if (kind === CodeTokenKind.Text || kind === CodeTokenKind.Comment) texts.push({start, end});
    });
    return index => !texts.some(({start, end}) => index >= start && index < end);
}

function partnerOf({index, own, other, step}: Bracket, codePoints: readonly number[], layout: CodeLayout, hasLanguage: boolean): number | undefined {
    let depth = 0;
    const firstLine = layout.lineOf(index);
    for (let line = firstLine; line >= 0 && line < layout.lineCount && Math.abs(line - firstLine) < MOST_LINES_SEARCHED; line += step) {
        const isPlain = plainOn(layout, line, hasLanguage), start = layout.startOf(line), end = layout.endOf(line);
        for (let at = line === firstLine ? index : step > 0 ? start : end - 1; at >= start && at < end; at += step) {
            const codePoint = codePoints[at];
            if ((codePoint !== own && codePoint !== other) || !isPlain(at)) continue;
            depth += codePoint === own ? 1 : -1;
            if (depth === 0) return at;
            if (at === index && depth !== 1) return undefined;
        }
        if (line === firstLine && depth === 0) return undefined;
    }
    return undefined;
}

export function matchingBrackets(codePoints: readonly number[], caret: number, layout: CodeLayout, hasLanguage: boolean): readonly CodeRange[] {
    const bracket = bracketAt(codePoints, caret - 1) ?? bracketAt(codePoints, caret);
    const partner = bracket === undefined ? undefined : partnerOf(bracket, codePoints, layout, hasLanguage);
    return bracket === undefined || partner === undefined ? NONE : [bracket.index, partner].map(start => ({start, end: start + 1}));
}
