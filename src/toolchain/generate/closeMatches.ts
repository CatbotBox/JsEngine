import {compareText} from "../textOrder";

const MAX_CLOSE_MATCHES = 3;
const MIN_ALLOWED_EDITS = 2;
const NAME_LENGTH_PER_ALLOWED_EDIT = 4;
const MIN_SHARED_WORD_LENGTH = 4;
const EDIT_COST = 1;
const MATCHING_CHARACTER_COST = 0;
const WORDS = /[A-Z]?[a-z]+|[A-Z]+(?![a-z])/g;

interface Candidate {
    readonly name: string;
    readonly edits: number;
}

function editDistance(a: string, b: string): number {
    let previous = Array.from({length: b.length + 1}, (_, index) => index);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        for (let j = 1; j <= b.length; j++) {
            const substitution = previous[j - 1] + (a[i - 1] === b[j - 1] ? MATCHING_CHARACTER_COST : EDIT_COST);
            current.push(Math.min(previous[j] + EDIT_COST, current[j - 1] + EDIT_COST, substitution));
        }
        previous = current;
    }
    return previous[b.length];
}

function longWordsOf(name: string): string[] {
    return (name.match(WORDS) ?? []).filter(word => word.length >= MIN_SHARED_WORD_LENGTH).map(word => word.toLowerCase());
}

function nearestNames(candidates: readonly Candidate[]): string[] {
    return [...candidates]
        .sort((a, b) => a.edits - b.edits || compareText(a.name, b.name))
        .slice(0, MAX_CLOSE_MATCHES)
        .map(candidate => candidate.name);
}

export function closeMatches(name: string, names: Iterable<string>): string[] {
    const wanted = name.toLowerCase();
    const allowedEdits = Math.max(MIN_ALLOWED_EDITS, Math.floor(name.length / NAME_LENGTH_PER_ALLOWED_EDIT));
    const candidates: Candidate[] = [...names].map(candidate => ({name: candidate, edits: editDistance(wanted, candidate.toLowerCase())}));
    return nearestNames(candidates.filter(candidate => candidate.edits <= allowedEdits || candidate.name.toLowerCase().includes(wanted)));
}

export function matchesSharingAWord(name: string, names: Iterable<string>): string[] {
    const wanted = name.toLowerCase();
    const words = longWordsOf(name);
    return nearestNames([...names]
        .filter(candidate => longWordsOf(candidate).some(word => words.includes(word)))
        .map(candidate => ({name: candidate, edits: editDistance(wanted, candidate.toLowerCase())})));
}
