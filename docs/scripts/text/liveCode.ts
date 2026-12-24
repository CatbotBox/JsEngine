import {CLIP_OWNER} from "./exampleMarker";
import type {LiveName} from "./exampleMarker";
import {jsonPlaces} from "./jsonPlaces";
import type {JsonPlace} from "./jsonPlaces";

const JSON_LANGUAGE = "json";
const TYPESCRIPT_LANGUAGES: readonly string[] = ["ts", "typescript"];
const CLASS_LINE = /^([ \t]*)(?:export\s+)?(?:default\s+)?(?:abstract\s+)?class\s+(\w+)/;
const INDENTATION = /^[ \t]*/;
const FIELD_LINE = /^\s*(?:public\s+)?(?:override\s+)?(\w+)(?:\s*:[^=]+)?\s*=\s*(.*)$/;
const FIELD_VALUE = /^(?:"([^"\\]*)"|'([^'\\]*)'|(-?(?:0[xX][\da-fA-F_]+|\d[\d_]*(?:\.\d+)?(?:[eE][+-]?\d+)?)|true|false))\s*(?:;|\/\/|$)/;
const JSON_NULL = "null";

export interface LiveCodeValue {
    readonly name: LiveName;
    readonly start: number;
    readonly end: number;
}

interface TextRange {
    readonly start: number;
    readonly end: number;
}

function jsonRange(root: JsonPlace, code: string, {owner, path}: LiveName): TextRange | undefined {
    const place = (owner === CLIP_OWNER ? path : [owner, ...path]).reduce<JsonPlace | undefined>((parent, key) => parent?.children?.get(key), root);
    const isSettable = place !== undefined && place.children === undefined && code.slice(place.start, place.end) !== JSON_NULL;
    return isSettable ? {start: place.start, end: place.end} : undefined;
}

function initialValueRange(line: string, lineStart: number, fieldName: string): TextRange | undefined {
    const field = FIELD_LINE.exec(line);
    if (field === null || field[1] !== fieldName) return undefined;
    const value = FIELD_VALUE.exec(field[2]);
    if (value === null) return undefined;
    const [, doubleQuoted, singleQuoted, plain] = value;
    const quoteLength = plain === undefined ? 1 : 0;
    const start = lineStart + line.length - field[2].length + quoteLength;
    return {start, end: start + (doubleQuoted ?? singleQuoted ?? plain).length};
}

function typescriptRange(code: string, {owner, path}: LiveName): TextRange | undefined {
    if (path.length !== 1) return undefined;
    let classIndentation: string | undefined, memberIndentation: string | undefined, lineStart = 0;
    for (const line of code.split("\n")) {
        const start = lineStart, indentation = INDENTATION.exec(line)![0], opened = CLASS_LINE.exec(line);
        lineStart += line.length + 1;
        if (classIndentation === undefined) {
            if (opened?.[2] === owner) classIndentation = opened[1];
            continue;
        }
        if (line.trim() === "") continue;
        if (indentation.length <= classIndentation.length) return undefined;
        memberIndentation ??= indentation;
        const range = indentation === memberIndentation ? initialValueRange(line, start, path[0]) : undefined;
        if (range !== undefined) return range;
    }
    return undefined;
}

export function liveCodeValues(language: string, code: string, live: readonly LiveName[]): readonly LiveCodeValue[] {
    const root = language === JSON_LANGUAGE ? jsonPlaces(code) : undefined;
    const rangeOf = (name: LiveName) => {
        if (root !== undefined) return jsonRange(root, code, name);
        return TYPESCRIPT_LANGUAGES.includes(language) ? typescriptRange(code, name) : undefined;
    };
    return live.flatMap(name => {
        const range = rangeOf(name);
        return range === undefined ? [] : [{name, ...range}];
    });
}

export function topTextIn(language: string, code: string, key: string): string | undefined {
    const place = language === JSON_LANGUAGE ? jsonPlaces(code)?.children?.get(key) : undefined;
    return place === undefined || place.children !== undefined ? undefined : code.slice(place.start, place.end);
}

export function ownersInCode(language: string, code: string): readonly string[] {
    const root = language === JSON_LANGUAGE ? jsonPlaces(code) : undefined;
    const isObject = root !== undefined && code[root.start] === "{";
    return isObject ? [...root.children?.keys() ?? []] : [];
}
