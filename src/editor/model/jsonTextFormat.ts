const WINDOWS_LINE_END = "\r\n";
const UNIX_LINE_END = "\n";
const DEFAULT_INDENT = "  ";
const INDENTED_LINE = /\n([ \t]+)\S/;
const TRAILING_LINE_END = /\r?\n$/;

export function jsonTextFormattedLike(original: string, value: unknown): string {
    const lineEnd = original.includes(WINDOWS_LINE_END) ? WINDOWS_LINE_END : UNIX_LINE_END;
    const indent = INDENTED_LINE.exec(original)?.[1] ?? DEFAULT_INDENT;
    const text = JSON.stringify(value, null, indent).split(UNIX_LINE_END).join(lineEnd);
    return TRAILING_LINE_END.test(original) ? text + lineEnd : text;
}
