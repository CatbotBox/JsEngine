import {COMMENT_END, COMMENT_START} from "./markdownBlocks";
import type {MarkdownSpan, MarkdownSpanKind} from "./markdownBlocks";
import {MarkdownError} from "./markdownError";

type SpanCloser = "end" | "]" | "*" | "**";

interface SpanContext {
    readonly kind: Exclude<MarkdownSpanKind, "code" | "comment">;
    readonly closer: SpanCloser;
    readonly insideLink: boolean;
}

const STAR_RUN = /\*+/y;
const BACKTICK_RUN = /`+/y;
const LINK_ADDRESS = /\(([^\s()<>\\]+)\)/y;
const RAW_HTML = /<[a-zA-Z/!?]/y;
const ENTITY = /&(?:[a-zA-Z][a-zA-Z0-9]*|#\d+|#[xX][\da-fA-F]+);/y;
const STRUCK_TEXT = /~~|~[^\s~](?:[^~]*[^\s~])?~/y;
const BARE_ADDRESS = /(?:https?:\/\/|www\.)[^\s]/y;
const MAIL_DOMAIN = /@[\w-]+(?:\.[\w-]+)+/y;
const MAIL_NAME_CHARACTER = /[\w.+-]/;
const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const WHITESPACE_OR_EDGE = /^\s?$/;
const PUNCTUATION = /[\p{P}$+<=>^`|~]/u;
const ESCAPABLE = /[!-/:-@[-`{-~]/;
const WHITESPACE_RUN = /[ \t\n]+/g;
const ONLY_SPACES = /^ *$/;
const LONGEST_STAR_RUN = 2;
const ESCAPE_LENGTH = 2;
const PLAIN_TEXT: SpanContext = {kind: "text", closer: "end", insideLink: false};

function opensStyle(before: string, after: string): boolean {
    if (WHITESPACE_OR_EDGE.test(after)) return false;
    return !PUNCTUATION.test(after) || WHITESPACE_OR_EDGE.test(before) || PUNCTUATION.test(before);
}

function closesStyle(before: string, after: string): boolean {
    return opensStyle(after, before);
}

function codeText(source: string): string {
    const text = source.replaceAll("\n", " ");
    const isPadded = text.startsWith(" ") && text.endsWith(" ") && !ONLY_SPACES.test(text);
    return isPadded ? text.slice(1, -1) : text;
}

class SpanReader {
    private _at = 0;

    public constructor(private readonly text: string, private readonly firstLine: number) {
    }

    public spansOf(context: SpanContext): MarkdownSpan[] {
        const start = this._at - context.closer.length;
        const spans: MarkdownSpan[] = [];
        let plain = "";
        const finishPlain = () => {
            if (plain !== "") spans.push({kind: context.kind, text: plain.replace(WHITESPACE_RUN, " ")});
            plain = "";
        };
        while (this._at < this.text.length) {
            if (this.passedCloser(context)) {
                finishPlain();
                return spans;
            }
            const nested = this.nestedSpans(context);
            if (nested === undefined) {
                plain += this.plainCharacter(context);
                continue;
            }
            finishPlain();
            spans.push(...nested);
        }
        if (context.closer !== "end") this.failUnclosed(start, context.closer === "]" ? "[" : context.closer);
        finishPlain();
        return spans;
    }

    private passedCloser({closer}: SpanContext): boolean {
        if (closer === "end") return false;
        const run = closer === "]" ? this.text[this._at] : this.matchHere(STAR_RUN)?.[0];
        if (run !== closer) return false;
        if (closer !== "]" && !closesStyle(this.characterBefore(), this.characterAfter(run.length))) return false;
        this._at += closer.length;
        return true;
    }

    private nestedSpans(context: SpanContext): readonly MarkdownSpan[] | undefined {
        switch (this.text[this._at]) {
            case "*": return this.styledSpans(context);
            case "`": return [this.codeSpan(context)];
            case "[": return this.linkSpans(context);
            case "<": return this.commentSpans();
            default: return undefined;
        }
    }

    private styledSpans(context: SpanContext): readonly MarkdownSpan[] | undefined {
        const run = this.matchHere(STAR_RUN)![0];
        const before = this.characterBefore(), after = this.characterAfter(run.length);
        const opens = opensStyle(before, after);
        if (!opens && !closesStyle(before, after)) return undefined;
        if (run === context.closer) this.fail(`"${run}" does not close here; put no space before it, and a space or punctuation after it`);
        if (run.length > LONGEST_STAR_RUN || context.kind !== "text") this.fail("bold and italic text cannot be combined; use one of them, and write \\* for a star");
        if (!opens) this.fail(`"${run}" starts nothing here; write **bold** or *italic* with no space inside the stars and no letter against them, and \\* for a star`);
        this._at += run.length;
        return this.spansOf({...context, kind: run === "*" ? "emphasis" : "strong", closer: run === "*" ? "*" : "**"});
    }

    private codeSpan(context: SpanContext): MarkdownSpan {
        if (context.kind !== "text") this.fail("code cannot be bold or italic; close the stars before the code");
        const run = this.matchHere(BACKTICK_RUN)![0];
        const start = this._at;
        const contentStart = start + run.length;
        for (const closing of this.text.slice(contentStart).matchAll(/`+/g)) {
            if (closing[0].length !== run.length) continue;
            this._at = contentStart + closing.index + run.length;
            return {kind: "code", text: codeText(this.text.slice(contentStart, contentStart + closing.index))};
        }
        return this.failUnclosed(start, run);
    }

    private commentSpans(): readonly MarkdownSpan[] | undefined {
        if (!this.text.startsWith(COMMENT_START, this._at)) return undefined;
        const contentStart = this._at + COMMENT_START.length, end = this.text.indexOf(COMMENT_END, contentStart);
        if (end < 0) this.fail(`the comment is never closed in this paragraph; end it with ${COMMENT_END}, or write \\< for the character itself`);
        this._at = end + COMMENT_END.length;
        return [{kind: "comment", text: this.text.slice(contentStart, end).trim()}];
    }

    private linkSpans(context: SpanContext): readonly MarkdownSpan[] {
        const start = this._at;
        if (context.insideLink) this.fail("a link cannot hold another [; write \\[ for the bracket itself");
        this._at++;
        if (this.text[this._at] === "^") this.fail("footnotes are not supported; put the note into the text");
        const spans = this.spansOf({...context, closer: "]", insideLink: true});
        const link = this.matchHere(LINK_ADDRESS);
        if (link === undefined || spans.every(span => span.kind === "comment")) return this.failAt(start, "a link is written [text](address), with an address without spaces, parentheses or a title; write \\[ for the bracket itself");
        this._at += link[0].length;
        return spans.map(span => ({...span, link: link[1]}));
    }

    private plainCharacter(context: SpanContext): string {
        const character = this.text[this._at];
        if (character === "\\") return this.escapedCharacter();
        this.refuseOtherSyntax(character, context);
        const run = character === "*" ? this.matchHere(STAR_RUN)![0] : character;
        this._at += run.length;
        return run;
    }

    private escapedCharacter(): string {
        const escaped = this.characterAfter(1);
        if (escaped === "" || escaped === "\n") this.fail("a line cannot end with \\; start a new paragraph instead");
        const isEscape = ESCAPABLE.test(escaped);
        this._at += isEscape ? ESCAPE_LENGTH : 1;
        return isEscape ? escaped : "\\";
    }

    private refuseOtherSyntax(character: string, {insideLink}: SpanContext): void {
        const before = this.characterBefore(), after = this.characterAfter(1);
        if (character === "!" && after === "[") this.fail("an image stands alone, on one line between empty lines, as ![what it shows](path)");
        if (character === "_" && opensStyle(before, after) && !LETTER_OR_DIGIT.test(before)) this.fail("italic text is written *text*; write \\_ for the character, or put a name into `code`");
        if (this.matchHere(RAW_HTML) !== undefined) this.fail("HTML is not supported; write \\< for the character, or put it into `code`");
        if (this.matchHere(ENTITY) !== undefined) this.fail("HTML entities are not supported; write the character itself, or \\& for &");
        if (this.matchHere(STRUCK_TEXT) !== undefined) this.fail("struck text is not supported; remove it, or write \\~ for the character");
        if (insideLink) return;
        const startsAddress = !LETTER_OR_DIGIT.test(before) && this.matchHere(BARE_ADDRESS) !== undefined;
        if (startsAddress) this.fail("a web address needs a text; write [text](address)");
        if (MAIL_NAME_CHARACTER.test(before) && this.matchHere(MAIL_DOMAIN) !== undefined) this.fail("a mail address needs `code` around it");
    }

    private matchHere(sticky: RegExp): RegExpExecArray | undefined {
        sticky.lastIndex = this._at;
        return sticky.exec(this.text) ?? undefined;
    }

    private characterBefore(): string {
        return this.text[this._at - 1] ?? "";
    }

    private characterAfter(length: number): string {
        return this.text[this._at + length] ?? "";
    }

    private failUnclosed(start: number, opener: string): never {
        return this.failAt(start, `"${opener}" is never closed; close it, or write \\${opener[0]} for the character itself`);
    }

    private fail(problem: string): never {
        return this.failAt(this._at, problem);
    }

    private failAt(position: number, problem: string): never {
        const linesBefore = this.text.slice(0, position).split("\n").length - 1;
        throw new MarkdownError(this.firstLine + linesBefore, problem);
    }
}

export function markdownSpansOf(text: string, firstLine: number): MarkdownSpan[] {
    return new SpanReader(text, firstLine).spansOf(PLAIN_TEXT);
}
