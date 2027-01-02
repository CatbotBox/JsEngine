import {codePointCount, codeUnitLength} from "../text/codePoints";
import type {CodeRange} from "./codeEditing";
import type {CodeSearch} from "./uiCodeArea";

const MOST_MATCHES = 10_000;
const BEYOND_ONE_UNIT = /[\ud800-\udfff]/;

function shownIn(text: string, matchesCase: boolean): string {
    if (matchesCase) return text;
    const lower = text.toLowerCase();
    return lower.length === text.length ? lower : text;
}

export function searchMatches(text: string, search: CodeSearch | undefined): CodeRange[] {
    if (search === undefined || search.text.length === 0) return [];
    const searched = shownIn(text, search.matchesCase), wanted = shownIn(search.text, search.matchesCase), length = codePointCount(search.text), found: CodeRange[] = [];
    const countsUnits = BEYOND_ONE_UNIT.test(text);
    let passedUnits = 0, passedCodePoints = 0;
    for (let at = searched.indexOf(wanted); at >= 0 && found.length < MOST_MATCHES; at = searched.indexOf(wanted, at + wanted.length)) {
        if (countsUnits) while (passedUnits < at) {
            passedUnits += codeUnitLength(text.codePointAt(passedUnits)!);
            passedCodePoints++;
        }
        const start = countsUnits ? passedCodePoints : at;
        found.push({start, end: start + length});
    }
    return found;
}

export function matchAfter(matches: readonly CodeRange[], index: number): CodeRange | undefined {
    return matches.find(match => match.start >= index) ?? matches[0];
}

export function matchBefore(matches: readonly CodeRange[], index: number): CodeRange | undefined {
    for (let at = matches.length - 1; at >= 0; at--) if (matches[at].end <= index) return matches[at];
    return matches[matches.length - 1];
}
