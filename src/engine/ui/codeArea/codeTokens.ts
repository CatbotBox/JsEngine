export const CodeTokenKind = {
    Plain: 0,
    Keyword: 1,
    Type: 2,
    Text: 3,
    Number: 4,
    Comment: 5,
    Mark: 6,
} as const;

export type CodeTokenKind = typeof CodeTokenKind[keyof typeof CodeTokenKind];

export interface CodeLineState {
    readonly key: string;
}

export type CodeTokenSink = (start: number, end: number, kind: CodeTokenKind) => void;

export interface CodeLanguage {
    readonly lineComment: string;
    readonly start: CodeLineState;

    readLine(codePoints: readonly number[], start: number, end: number, state: CodeLineState, sink?: CodeTokenSink): CodeLineState;
}
