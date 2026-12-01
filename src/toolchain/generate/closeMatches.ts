import {compareText} from "./projectSources";

const MAX_CLOSE_MATCHES = 3;
const MIN_ALLOWED_EDITS = 2;
const NAME_LENGTH_PER_ALLOWED_EDIT = 4;
const EDIT_COST = 1;
const MATCHING_CHARACTER_COST = 0;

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

export function closeMatches(name: string, names: Iterable<string>): string[] {
    const wanted = name.toLowerCase();
    const allowedEdits = Math.max(MIN_ALLOWED_EDITS, Math.floor(name.length / NAME_LENGTH_PER_ALLOWED_EDIT));
    const candidates: Candidate[] = [...names].map(candidate => ({name: candidate, edits: editDistance(wanted, candidate.toLowerCase())}));
    return candidates
        .filter(candidate => candidate.edits <= allowedEdits || candidate.name.toLowerCase().includes(wanted))
        .sort((a, b) => a.edits - b.edits || compareText(a.name, b.name))
        .slice(0, MAX_CLOSE_MATCHES)
        .map(candidate => candidate.name);
}
