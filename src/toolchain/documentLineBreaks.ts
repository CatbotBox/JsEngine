const LF = "\n";
const CRLF = "\r\n";

export function withLineBreaksOf(original: string, text: string): string {
    const lineBreak = original.includes(CRLF) ? CRLF : LF;
    const body = text.endsWith(LF) ? text.slice(0, -LF.length) : text;
    const end = original.endsWith(LF) ? lineBreak : "";
    return body.split(LF).join(lineBreak) + end;
}
