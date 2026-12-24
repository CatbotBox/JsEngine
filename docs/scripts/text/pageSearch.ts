export interface SearchEntry {
    readonly address: string;
    readonly title: string;
    readonly heading: string;
    readonly id: string;
    readonly text: string;
}

export interface TextPiece {
    readonly text: string;
    readonly matches: boolean;
}

export interface SearchResult {
    readonly entry: SearchEntry;
    readonly excerpt: readonly TextPiece[];
}

interface TextWord {
    readonly word: string;
    readonly start: number;
    readonly end: number;
}

interface SearchableEntry {
    readonly entry: SearchEntry;
    readonly title: readonly TextWord[];
    readonly heading: readonly TextWord[];
    readonly text: readonly TextWord[];
}

const WORD = /[\p{L}\p{N}]+/gu;
const WORD_PART = /\p{Lu}+(?!\p{Ll})|\p{Lu}?[^\p{Lu}\p{N}]+|\p{N}+/gu;
const TITLE_WEIGHT = 9;
const HEADING_WEIGHT = 3;
const TEXT_WEIGHT = 1;
const MOST_RESULTS = 12;
const EXCERPT_CHARACTERS_BEFORE = 50;
const EXCERPT_CHARACTERS = 150;
const CUT_MARK = "…";

function wordsOf(text: string): readonly TextWord[] {
    return [...text.matchAll(WORD)].flatMap(({0: whole, index}) => {
        const parts = [...whole.matchAll(WORD_PART)].map(part => ({word: part[0].toLowerCase(), start: index + part.index, end: index + part.index + part[0].length}));
        const wholeWord = {word: whole.toLowerCase(), start: index, end: index + whole.length};
        return parts.length > 1 ? [wholeWord, ...parts] : [wholeWord];
    });
}

function hasPrefix(words: readonly TextWord[], prefix: string): boolean {
    return words.some(({word}) => word.startsWith(prefix));
}

function scoreOf({entry, title, heading, text}: SearchableEntry, prefixes: readonly string[]): number {
    const isFirstSection = entry.heading === "";
    const isFoundInSection = isFirstSection || prefixes.some(prefix => hasPrefix(heading, prefix) || hasPrefix(text, prefix));
    if (!isFoundInSection) return 0;
    let score = 0;
    for (const prefix of prefixes) {
        if (hasPrefix(title, prefix)) score += isFirstSection ? TITLE_WEIGHT : TEXT_WEIGHT;
        else if (!hasPrefix(heading, prefix) && !hasPrefix(text, prefix)) return 0;
        if (hasPrefix(heading, prefix)) score += HEADING_WEIGHT;
        else if (hasPrefix(text, prefix)) score += TEXT_WEIGHT;
    }
    return score;
}

function excerptOf({entry: {text}, text: words}: SearchableEntry, prefixes: readonly string[]): readonly TextPiece[] {
    const matching = words.filter(({word}) => prefixes.some(prefix => word.startsWith(prefix)));
    const firstMatch = matching[0]?.start ?? 0;
    const start = words.find(word => word.start >= firstMatch - EXCERPT_CHARACTERS_BEFORE)?.start ?? 0;
    const farthest = start + EXCERPT_CHARACTERS;
    const lastWord = farthest < text.length ? words.findLast(word => word.end <= farthest) : undefined;
    const end = lastWord?.end ?? text.length;
    const pieces: TextPiece[] = start > 0 ? [{text: CUT_MARK, matches: false}] : [];
    let at = start;
    for (const match of matching) {
        if (match.start < at || match.end > end) continue;
        if (match.start > at) pieces.push({text: text.slice(at, match.start), matches: false});
        pieces.push({text: text.slice(match.start, match.end), matches: true});
        at = match.end;
    }
    const rest = text.slice(at, end) + (end < text.length ? CUT_MARK : "");
    return rest === "" ? pieces : [...pieces, {text: rest, matches: false}];
}

export class PageSearch {
    private readonly _entries: readonly SearchableEntry[];

    public constructor(entries: readonly SearchEntry[]) {
        this._entries = entries.map(entry => ({entry, title: wordsOf(entry.title), heading: wordsOf(entry.heading), text: wordsOf(entry.text)}));
    }

    public resultsFor(query: string): readonly SearchResult[] {
        const prefixes = [...query.matchAll(WORD)].map(([word]) => word.toLowerCase());
        if (prefixes.length === 0) return [];
        return this._entries
            .map(entry => ({entry, score: scoreOf(entry, prefixes)}))
            .filter(({score}) => score > 0)
            .sort((a, b) => b.score - a.score)
            .slice(0, MOST_RESULTS)
            .map(({entry}) => ({entry: entry.entry, excerpt: excerptOf(entry, prefixes)}));
    }
}
