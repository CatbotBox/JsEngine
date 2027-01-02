import {closeMatches, matchesSharingAWord} from "../generate/closeMatches";
import {limitedNames} from "../output/textLimits";

export const SCHEMAS_COMMAND = "jsengine inspect schemas";

const MAX_NAMES_LISTED = 12;
const NO_NAMES = 0;

export function closeMatchHint(name: string, candidates: Iterable<string>): string {
    const names = [...new Set(candidates)];
    const near = closeMatches(name, names);
    const matches = near.length > NO_NAMES ? near : matchesSharingAWord(name, names);
    return matches.length === NO_NAMES ? "" : `; did you mean ${matches.join(", ")}?`;
}

export function validNamesHint(name: string, candidates: Iterable<string>, listingCommandOrNone?: string): string {
    const names = [...new Set(candidates)];
    const close = closeMatchHint(name, names);
    if (close.length > NO_NAMES || names.length === NO_NAMES) return close;
    if (listingCommandOrNone !== undefined && names.length > MAX_NAMES_LISTED) return `; ${listingCommandOrNone} lists them`;
    return `; it has ${limitedNames(names, MAX_NAMES_LISTED)}`;
}
