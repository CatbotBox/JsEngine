const NAME_SEPARATOR = ", ";
const CUT_MARK = "…";
const FIRST = 0;

export function countText(count: number, one: string, several = `${one}s`): string {
    return `${count.toLocaleString("en-US")} ${count === 1 ? one : several}`;
}

export function clippedText(text: string, maxCharacters: number): string {
    if (text.length <= maxCharacters) return text;
    return `${text.slice(FIRST, maxCharacters)}${CUT_MARK} (${countText(text.length, "character")})`;
}

export function limitedNames(names: readonly string[], maxNames: number): string {
    const left = names.length - maxNames;
    return left <= 0 ? names.join(NAME_SEPARATOR) : `${names.slice(FIRST, maxNames).join(NAME_SEPARATOR)} and ${left} more`;
}

export function limitedLines(lines: readonly string[], maxLines: number, moreHint: string): string[] {
    const left = lines.length - maxLines;
    return left <= 0 ? [...lines] : [...lines.slice(FIRST, maxLines), `${CUT_MARK} ${left} more; ${moreHint}`];
}
