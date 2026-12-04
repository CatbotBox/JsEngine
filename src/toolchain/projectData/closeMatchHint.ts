import {closeMatches} from "../generate/closeMatches";

export function closeMatchHint(name: string, candidates: Iterable<string>): string {
    const matches = closeMatches(name, candidates);
    return matches.length === 0 ? "" : `; did you mean ${matches.join(", ")}?`;
}
