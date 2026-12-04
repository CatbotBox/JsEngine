export const PREFIX_SEARCH_RANK = 0;
export const WORD_START_SEARCH_RANK = 1;
export const SUBSTRING_SEARCH_RANK = 2;
export const SUBSEQUENCE_SEARCH_RANK = 3;

const WHITESPACE = /\s+/;
const WORD_CHARACTER = /[a-z0-9]/;
const NOT_FOUND = -1;
const NO_NEEDLE_LENGTH = 0;

interface RankedIndex {
    readonly index: number;
    readonly rank: number;
}

export function searchNeedle(query: string): string {
    return query.trim().toLowerCase();
}

function startsWord(haystack: string, token: string): boolean {
    for (let at = haystack.indexOf(token); at !== NOT_FOUND; at = haystack.indexOf(token, at + 1)) {
        if (at === 0 || !WORD_CHARACTER.test(haystack.charAt(at - 1))) return true;
    }
    return false;
}

function isSubsequence(needle: string, haystack: string): boolean {
    let at = 0;
    for (const character of needle) {
        at = haystack.indexOf(character, at);
        if (at === NOT_FOUND) return false;
        at++;
    }
    return true;
}

export function searchRank(needle: string, label: string, haystack: string): number | undefined {
    if (needle.length === NO_NEEDLE_LENGTH || label.toLowerCase().startsWith(needle)) return PREFIX_SEARCH_RANK;
    const lowered = haystack.toLowerCase();
    const tokens = needle.split(WHITESPACE).filter(token => token.length > NO_NEEDLE_LENGTH);
    if (tokens.every(token => lowered.includes(token))) return tokens.every(token => startsWord(lowered, token)) ? WORD_START_SEARCH_RANK : SUBSTRING_SEARCH_RANK;
    return isSubsequence(tokens.join(""), lowered) ? SUBSEQUENCE_SEARCH_RANK : undefined;
}

export function rankedSearchIndices(needle: string, count: number, labelAt: (index: number) => string, haystackAt: (index: number) => string): number[] {
    const ranked: RankedIndex[] = [];
    for (let index = 0; index < count; index++) {
        const rank = searchRank(needle, labelAt(index), haystackAt(index));
        if (rank !== undefined) ranked.push({index, rank});
    }
    return ranked.sort((a, b) => a.rank - b.rank || a.index - b.index).map(entry => entry.index);
}
