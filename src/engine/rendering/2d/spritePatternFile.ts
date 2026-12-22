import {structFields} from "../../scene/componentSchemaBuilder";
import type {StructFieldType} from "../../scene/fieldSchema";
import {HEX_COLOR_EXPECTATION, hexColorOf, rgbOfHexColorText} from "../../scene/hexColor";
import {describeJson, isSceneJsonObject, versionedDocumentJson} from "../../scene/sceneDocument";
import type {SceneJsonObject} from "../../scene/sceneDocument";
import {SpritePatternColor} from "./spritePattern";
import type {SpritePatternSource} from "./spritePattern";

export const SPRITE_PATTERN_FILE_FORMAT = "jsengine-sprite-pattern";
export const SPRITE_PATTERN_FILE_VERSION = 1;
export const SPRITE_PATTERN_FILE_SUFFIX = ".pattern.json";
export const SPRITE_PATTERN_TYPE_NAME = "SpritePattern";
export const SPRITE_PATTERN_COLOR_TYPE_NAME = "SpritePatternColor";

const ROWS_KEY = "rows";
const PALETTE_KEY = "palette";
const CHAR_KEY = "char";
const RGB_KEY = "rgb";
const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

export type SpritePatternErrorOf = (key: string, expectation: string, actual: unknown) => Error;

export function spritePatternColorFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: SPRITE_PATTERN_COLOR_TYPE_NAME,
        fields: structFields<SpritePatternColor>().string(CHAR_KEY).rgb(RGB_KEY).build(),
        create: () => new SpritePatternColor(),
    };
}

export function spritePatternFieldType(): StructFieldType {
    return {
        kind: "struct",
        typeName: SPRITE_PATTERN_TYPE_NAME,
        fields: [
            {key: ROWS_KEY, kind: "textLines"},
            {key: PALETTE_KEY, kind: "list", element: spritePatternColorFieldType()},
        ],
    };
}

export function isSpritePatternJson(json: SceneJsonObject): boolean {
    return json[ROWS_KEY] !== undefined;
}

export function isSpritePatternFile(path: string): boolean {
    return path.toLowerCase().endsWith(SPRITE_PATTERN_FILE_SUFFIX);
}

function decodedRows(json: unknown, errorOf: SpritePatternErrorOf): string[] {
    if (!Array.isArray(json) || !json.every(row => typeof row === "string")) throw errorOf(ROWS_KEY, "an array of strings", json);
    return json as string[];
}

function decodedColor(json: unknown, index: number, errorOf: SpritePatternErrorOf): SpritePatternColor {
    const key = `${PALETTE_KEY}[${index}]`;
    if (!isSceneJsonObject(json)) throw errorOf(key, `an object with "${CHAR_KEY}" and "${RGB_KEY}"`, json);
    const char = json[CHAR_KEY];
    if (typeof char !== "string") throw errorOf(`${key}.${CHAR_KEY}`, "a string", char);
    const rgb = rgbOfHexColorText(json[RGB_KEY]);
    if (rgb === undefined) throw errorOf(`${key}.${RGB_KEY}`, HEX_COLOR_EXPECTATION, json[RGB_KEY]);
    return new SpritePatternColor(char, rgb);
}

export function decodeSpritePatternJson(json: SceneJsonObject, errorOf: SpritePatternErrorOf): SpritePatternSource {
    const rows = decodedRows(json[ROWS_KEY], errorOf);
    const palette = json[PALETTE_KEY];
    if (!Array.isArray(palette)) throw errorOf(PALETTE_KEY, "an array", palette);
    return {rows, palette: palette.map((color, index) => decodedColor(color, index, errorOf))};
}

export function encodeSpritePatternJson(pattern: SpritePatternSource): SceneJsonObject {
    return {
        [ROWS_KEY]: [...pattern.rows],
        [PALETTE_KEY]: pattern.palette.map(color => ({[CHAR_KEY]: color.char, [RGB_KEY]: hexColorOf(color.rgb)})),
    };
}

function fileLabel(path: string | undefined): string {
    return path === undefined ? "Sprite pattern" : `Sprite pattern "${path}"`;
}

function fileError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return new Error(`${fileLabel(path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function spritePatternFileJson(pattern: SpritePatternSource): SceneJsonObject {
    return {format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, ...encodeSpritePatternJson(pattern)};
}

export function spritePatternFileText(document: SceneJsonObject): string {
    return JSON.stringify(document, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}

export function spritePatternJsonOf(source: unknown, path?: string): SceneJsonObject {
    return versionedDocumentJson(source, fileLabel(path), SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION);
}

export function parseSpritePatternFile(source: unknown, path?: string): SpritePatternSource {
    const json = spritePatternJsonOf(source, path);
    return decodeSpritePatternJson(json, (key, expectation, actual) => fileError(path, key, expectation, actual));
}
