import {decodeMappings, SEGMENT_FIELDS} from "../../editor/model/sourceMaps";

export interface ModuleMap {
    readonly source: string;
    readonly text: string;
    readonly mappings: string;
    readonly firstLine: number;
}

interface SourcePosition {
    readonly line: number;
    readonly column: number;
}

const SOURCE_MAP_VERSION = 3;
const BASE64_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const VLQ_SHIFT = 5;
const VLQ_CONTINUATION_BIT = 1 << VLQ_SHIFT;
const VLQ_VALUE_MASK = VLQ_CONTINUATION_BIT - 1;
const LINE_SEPARATOR = ";";
const FIRST_SEGMENT = /[^;,]+/;
const START: SourcePosition = {line: 0, column: 0};
const SOURCE_LINE_FIELD = 2;
const SOURCE_COLUMN_FIELD = 3;

function encodedVlq(value: number): string {
    let rest = value < 0 ? -value << 1 | 1 : value << 1, text = "";
    do {
        const digit = rest & VLQ_VALUE_MASK;
        rest >>>= VLQ_SHIFT;
        text += BASE64_ALPHABET[rest > 0 ? digit | VLQ_CONTINUATION_BIT : digit];
    } while (rest > 0);
    return text;
}

function lastPositionIn(mappings: string): SourcePosition {
    const {segments} = decodeMappings(mappings), last = segments.length - SEGMENT_FIELDS;
    return last < 0 ? START : {line: segments[last + SOURCE_LINE_FIELD], column: segments[last + SOURCE_COLUMN_FIELD]};
}

function startingAfter(mappings: string, sourcesSkipped: number, previous: SourcePosition): string {
    return mappings.replace(FIRST_SEGMENT, segment => {
        const [generatedColumn, , line, column] = decodeMappings(segment).segments;
        return [generatedColumn, sourcesSkipped, line - previous.line, column - previous.column].map(encodedVlq).join("");
    });
}

export function joinedSourceMap(modules: readonly ModuleMap[]): string {
    let mappings = "", line = 0, previous = START, sourcesSkipped = 0;
    for (const module of modules) {
        mappings += LINE_SEPARATOR.repeat(module.firstLine - line);
        line = module.firstLine + module.mappings.split(LINE_SEPARATOR).length - 1;
        mappings += startingAfter(module.mappings, sourcesSkipped, previous);
        if (module.mappings.length === 0) {
            sourcesSkipped++;
            continue;
        }
        previous = lastPositionIn(module.mappings);
        sourcesSkipped = 1;
    }
    return JSON.stringify({version: SOURCE_MAP_VERSION, sources: modules.map(module => module.source), sourcesContent: modules.map(module => module.text), names: [], mappings});
}
