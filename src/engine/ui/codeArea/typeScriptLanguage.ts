import {CodeTokenKind} from "./codeTokens";
import type {CodeLanguage, CodeLineState, CodeTokenSink} from "./codeTokens";

class ScriptState implements CodeLineState {
    public readonly key: string;

    public constructor(public readonly inComment: boolean, public readonly inTemplate: boolean, public readonly openBraces: readonly number[]) {
        this.key = `${inComment ? COMMENT_MARK : ""}${inTemplate ? TEMPLATE_MARK : ""}${openBraces.join()}`;
    }
}

const COMMENT_MARK = "*";
const TEMPLATE_MARK = "`";
const SLASH = 0x2f, STAR = 0x2a, BACKSLASH = 0x5c, BACKTICK = 0x60, QUOTE = 0x22, APOSTROPHE = 0x27, DOLLAR = 0x24, UNDERSCORE = 0x5f, HASH = 0x23, AT = 0x40, DOT = 0x2e;
const OPEN_BRACE = 0x7b, CLOSE_BRACE = 0x7d, OPEN_BRACKET = 0x5b, CLOSE_BRACKET = 0x5d, CLOSE_PARENTHESIS = 0x29;
const DIGIT_0 = 0x30, DIGIT_9 = 0x39, UPPER_A = 0x41, UPPER_Z = 0x5a, LOWER_A = 0x61, LOWER_Z = 0x7a, FIRST_BEYOND_ASCII = 0x80;
const OUTSIDE_TEMPLATES: readonly number[] = [];
const KEYWORDS: ReadonlySet<string> = new Set((
    "abstract any as asserts async await bigint boolean break case catch class const constructor continue debugger declare default delete do else enum export extends false finally for from function get if implements import in infer instanceof interface is keyof let module namespace never new null number object of override package private protected public readonly return satisfies set static string super switch symbol this throw true try type typeof undefined unique unknown var void while with yield"
).split(" "));
const BEFORE_EXPRESSIONS: ReadonlySet<string> = new Set(["return", "typeof", "case", "in", "of", "delete", "void", "throw", "new", "do", "else", "instanceof", "await", "yield"]);

function isDigit(codePoint: number): boolean {
    return codePoint >= DIGIT_0 && codePoint <= DIGIT_9;
}

function isNameStart(codePoint: number): boolean {
    return (codePoint >= LOWER_A && codePoint <= LOWER_Z) || (codePoint >= UPPER_A && codePoint <= UPPER_Z) || codePoint === UNDERSCORE || codePoint === DOLLAR || codePoint === HASH || codePoint === AT || codePoint >= FIRST_BEYOND_ASCII;
}

function isNamePart(codePoint: number): boolean {
    return isNameStart(codePoint) || isDigit(codePoint);
}

const START = new ScriptState(false, false, OUTSIDE_TEMPLATES);

class LineReader {
    private at: number;
    private inComment: boolean;
    private inTemplate: boolean;
    private openBraces: readonly number[];
    private expressionMayStart = true;

    public constructor(private readonly codePoints: readonly number[], start: number, private readonly end: number, private readonly from: ScriptState, private readonly sink: CodeTokenSink | undefined) {
        this.at = start;
        this.inComment = from.inComment;
        this.inTemplate = from.inTemplate;
        this.openBraces = from.openBraces;
    }

    public read(): ScriptState {
        while (this.at < this.end) {
            if (this.inComment) this.comment();
            else if (this.inTemplate) this.template();
            else this.code();
        }
        const {from} = this;
        if (this.inComment === from.inComment && this.inTemplate === from.inTemplate && this.openBraces === from.openBraces) return from;
        const state = new ScriptState(this.inComment, this.inTemplate, this.openBraces);
        return state.key === START.key ? START : state;
    }

    private token(start: number, kind: CodeTokenKind): void {
        if (this.at > start) this.sink?.(start, this.at, kind);
    }

    private comment(): void {
        const start = this.at;
        while (this.at < this.end && !(this.codePoints[this.at] === STAR && this.codePoints[this.at + 1] === SLASH && this.at + 1 < this.end)) this.at++;
        if (this.at < this.end) {
            this.at += 2;
            this.inComment = false;
        }
        this.token(start, CodeTokenKind.Comment);
    }

    private template(): void {
        const start = this.at;
        while (this.at < this.end) {
            const codePoint = this.codePoints[this.at];
            if (codePoint === BACKTICK) {
                this.at++;
                this.inTemplate = false;
                this.expressionMayStart = false;
                break;
            }
            if (codePoint === DOLLAR && this.codePoints[this.at + 1] === OPEN_BRACE && this.at + 1 < this.end) {
                this.token(start, CodeTokenKind.Text);
                const mark = this.at;
                this.at += 2;
                this.token(mark, CodeTokenKind.Mark);
                this.inTemplate = false;
                this.openBraces = [...this.openBraces, 0];
                this.expressionMayStart = true;
                return;
            }
            this.at += codePoint === BACKSLASH ? 2 : 1;
        }
        this.at = Math.min(this.at, this.end);
        this.token(start, CodeTokenKind.Text);
    }

    private code(): void {
        const {codePoints} = this, start = this.at, codePoint = codePoints[start], next = start + 1 < this.end ? codePoints[start + 1] : 0;
        if (codePoint === SLASH && next === SLASH) {
            this.at = this.end;
            this.token(start, CodeTokenKind.Comment);
        } else if (codePoint === SLASH && next === STAR) {
            this.at += 2;
            this.inComment = true;
            this.token(start, CodeTokenKind.Comment);
        } else if (codePoint === QUOTE || codePoint === APOSTROPHE) this.quoted(codePoint);
        else if (codePoint === BACKTICK) {
            this.at++;
            this.inTemplate = true;
            this.token(start, CodeTokenKind.Text);
        } else if (isDigit(codePoint) || (codePoint === DOT && isDigit(next))) {
            while (this.at < this.end && (isNamePart(codePoints[this.at]) || codePoints[this.at] === DOT)) this.at++;
            this.expressionMayStart = false;
            this.token(start, CodeTokenKind.Number);
        } else if (isNameStart(codePoint)) this.name();
        else if (codePoint === SLASH && this.expressionMayStart) this.pattern();
        else this.sign(codePoint);
    }

    private quoted(quote: number): void {
        const start = this.at++;
        while (this.at < this.end && this.codePoints[this.at] !== quote) this.at += this.codePoints[this.at] === BACKSLASH ? 2 : 1;
        this.at = Math.min(this.at + 1, this.end);
        this.expressionMayStart = false;
        this.token(start, CodeTokenKind.Text);
    }

    private pattern(): void {
        const start = this.at++;
        let inClass = false;
        while (this.at < this.end) {
            const codePoint = this.codePoints[this.at];
            if (codePoint === SLASH && !inClass) break;
            if (codePoint === OPEN_BRACKET) inClass = true;
            if (codePoint === CLOSE_BRACKET) inClass = false;
            this.at += codePoint === BACKSLASH ? 2 : 1;
        }
        this.at = Math.min(this.at + 1, this.end);
        while (this.at < this.end && isNamePart(this.codePoints[this.at])) this.at++;
        this.expressionMayStart = false;
        this.token(start, CodeTokenKind.Text);
    }

    private name(): void {
        const start = this.at;
        let name = "";
        while (this.at < this.end && isNamePart(this.codePoints[this.at])) name += String.fromCodePoint(this.codePoints[this.at++]);
        const isKeyword = KEYWORDS.has(name) && this.codePoints[start - 1] !== DOT, first = this.codePoints[start];
        this.expressionMayStart = isKeyword && BEFORE_EXPRESSIONS.has(name);
        this.token(start, isKeyword ? CodeTokenKind.Keyword : first >= UPPER_A && first <= UPPER_Z ? CodeTokenKind.Type : CodeTokenKind.Plain);
    }

    private sign(codePoint: number): void {
        const start = this.at++, depth = this.openBraces[this.openBraces.length - 1];
        if (codePoint > 0x20) this.expressionMayStart = codePoint !== CLOSE_PARENTHESIS && codePoint !== CLOSE_BRACKET && codePoint !== CLOSE_BRACE;
        if (depth === undefined || (codePoint !== OPEN_BRACE && codePoint !== CLOSE_BRACE)) {
            this.token(start, CodeTokenKind.Plain);
            return;
        }
        const around = this.openBraces.slice(0, -1);
        if (codePoint === OPEN_BRACE) this.openBraces = [...around, depth + 1];
        else if (depth > 0) this.openBraces = [...around, depth - 1];
        else {
            this.openBraces = around.length === 0 ? OUTSIDE_TEMPLATES : around;
            this.inTemplate = true;
        }
        this.token(start, this.inTemplate ? CodeTokenKind.Mark : CodeTokenKind.Plain);
    }
}

export const TYPESCRIPT_LANGUAGE: CodeLanguage = {
    lineComment: "//",
    start: START,
    readLine: (codePoints, start, end, state, sink) => new LineReader(codePoints, start, end, state as ScriptState, sink).read(),
};
