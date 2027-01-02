const UNSHOWABLE = /[\p{Cc}\p{Zl}\p{Zp}\u00AD\u061C\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/u;
const UNSHOWABLE_RUNS = new RegExp(`${UNSHOWABLE.source}+`, "gu");
const SPACE = " ";
const CUT_MARK = "…";
const LINE_BREAK = "\n";

export function holdsUnshowableCharacters(text: string): boolean {
    return UNSHOWABLE.test(text);
}

export function characterCount(text: string): number {
    return [...text].length;
}

export function cutText(text: string, mostCharacters: number): string {
    if (text.length <= mostCharacters) return text;
    const characters = [...text.slice(0, mostCharacters * 2)];
    return characters.length <= mostCharacters && text.length <= mostCharacters * 2 ? text : characters.slice(0, mostCharacters - CUT_MARK.length).join("") + CUT_MARK;
}

export function oneLineText(text: string, mostCharacters: number): string {
    const start = text.length > mostCharacters * 4 ? text.slice(0, mostCharacters * 4) + CUT_MARK : text;
    return cutText(start.replace(UNSHOWABLE_RUNS, SPACE).trim(), mostCharacters);
}

export function shortText(text: string, mostCharacters: number, mostLines: number): string {
    const lines = cutText(text, mostCharacters).split(LINE_BREAK);
    return lines.length <= mostLines ? lines.join(LINE_BREAK) : [...lines.slice(0, mostLines), CUT_MARK].join(LINE_BREAK);
}
