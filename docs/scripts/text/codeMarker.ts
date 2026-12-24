import {liveNameOf} from "./exampleMarker";
import type {LiveName} from "./exampleMarker";

const CODE_MARKER = /^code:\s*(\S.*?)(?:\s+keys:\s*(.*?))?(?:\s+live:\s*(.*?))?\s*$/s;
const PART_SEPARATOR = "#";
const WORDS = /\S+/g;

export interface CodeMarker {
    readonly file: string;
    readonly part: string | undefined;
    readonly keys: readonly string[];
    readonly live: readonly LiveName[];
}

function wordsOf(text: string | undefined): readonly string[] {
    return text?.match(WORDS) ?? [];
}

export function codeMarkerOf(commentText: string): CodeMarker | undefined {
    const found = CODE_MARKER.exec(commentText);
    if (found === null) return undefined;
    const [, target, keys, live] = found;
    const partStart = target.indexOf(PART_SEPARATOR);
    return {
        file: partStart < 0 ? target : target.slice(0, partStart),
        part: partStart < 0 ? undefined : target.slice(partStart + 1),
        keys: wordsOf(keys),
        live: wordsOf(live).map(liveNameOf),
    };
}
