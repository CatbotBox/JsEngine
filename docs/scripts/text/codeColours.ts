export type CodeColour = "comment" | "string" | "keyword" | "number";

export interface CodePiece {
    readonly text: string;
    readonly colour?: CodeColour;
}

interface CodeRule {
    readonly pattern: RegExp;
    readonly colourOf: (text: string) => CodeColour | undefined;
}

const TYPESCRIPT_KEYWORDS: ReadonlySet<string> = new Set(`
    abstract any as async await boolean break case catch class const constructor continue declare default delete do else enum
    export extends false finally for from function get if implements import in instanceof interface is keyof let never new null
    number object of override private protected public readonly return satisfies set static string super switch symbol this
    throw true try type typeof undefined unknown var void while yield
`.trim().split(/\s+/));
const SHELL_KEYWORDS: ReadonlySet<string> = new Set(["if", "then", "else", "elif", "fi", "for", "in", "do", "done", "while", "case", "esac", "function", "export"]);

const NUMBER: CodeRule = {pattern: /(?:0[xX][\da-fA-F_]+|0[bB][01_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)(?![\w$])/y, colourOf: () => "number"};
const QUOTED: CodeRule = {pattern: /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/y, colourOf: () => "string"};

const TYPESCRIPT_RULES: readonly CodeRule[] = [
    {pattern: /\/\/.*|\/\*[\s\S]*?\*\//y, colourOf: () => "comment"},
    QUOTED,
    {pattern: /`(?:\\[\s\S]|[^`\\])*`/y, colourOf: () => "string"},
    {pattern: /(?<=[=(,:[!&|?{};\n]\s*)\/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\[\n])+\/[a-z]*/y, colourOf: () => "string"},
    {pattern: /\.\s*[\p{L}_$][\p{L}\p{N}_$]*/uy, colourOf: () => undefined},
    {pattern: /[\p{L}_$][\p{L}\p{N}_$]*/uy, colourOf: word => TYPESCRIPT_KEYWORDS.has(word) ? "keyword" : undefined},
    NUMBER,
];

const JSON_RULES: readonly CodeRule[] = [
    {pattern: /"(?:\\.|[^"\\\n])*"(?=\s*:)/y, colourOf: () => undefined},
    QUOTED,
    {pattern: /\b(?:true|false|null)\b/y, colourOf: () => "keyword"},
    {...NUMBER, pattern: /-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/y},
];

const SHELL_RULES: readonly CodeRule[] = [
    {pattern: /(?<=^|\s)#.*/my, colourOf: () => "comment"},
    {pattern: /"(?:\\[\s\S]|[^"\\])*"|'[^']*'/y, colourOf: () => "string"},
    {pattern: /[^\s"'#]+/y, colourOf: word => SHELL_KEYWORDS.has(word) ? "keyword" : undefined},
];

const RULES_BY_LANGUAGE: Readonly<Record<string, readonly CodeRule[]>> = {
    ts: TYPESCRIPT_RULES,
    typescript: TYPESCRIPT_RULES,
    js: TYPESCRIPT_RULES,
    javascript: TYPESCRIPT_RULES,
    json: JSON_RULES,
    sh: SHELL_RULES,
    bash: SHELL_RULES,
};

function pieceAt(rules: readonly CodeRule[], code: string, at: number): CodePiece {
    for (const {pattern, colourOf} of rules) {
        pattern.lastIndex = at;
        const text = pattern.exec(code)?.[0];
        if (text !== undefined) return {text, colour: colourOf(text)};
    }
    return {text: String.fromCodePoint(code.codePointAt(at)!)};
}

export function colouredCode(language: string, code: string): readonly CodePiece[] {
    const rules = RULES_BY_LANGUAGE[language] ?? [];
    const pieces: CodePiece[] = [];
    let plain = "";
    for (let at = 0; at < code.length;) {
        const piece = pieceAt(rules, code, at);
        at += piece.text.length;
        if (piece.colour === undefined) {
            plain += piece.text;
            continue;
        }
        if (plain !== "") pieces.push({text: plain});
        plain = "";
        pieces.push(piece);
    }
    return plain === "" ? pieces : [...pieces, {text: plain}];
}
