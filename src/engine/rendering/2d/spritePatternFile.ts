import {structFields} from "../../scene/componentSchemaBuilder";
import type {StructFieldType} from "../../scene/fieldSchema";
import {HEX_COLOR_EXPECTATION, hexColorText, rgbOfHexColorText} from "../../rendering/hexColor";
import {documentErrorOf, documentFileText, documentLabel, isSceneJsonObject, versionedDocumentJson} from "../../scene/sceneDocument";
import type {DocumentErrorOf, SceneJsonObject} from "../../scene/sceneDocument";
import {decodePixelsPerUnit, pixelsPerUnitMember} from "./pixelsPerUnit";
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
const DOCUMENT_KIND = "Sprite pattern";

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

function decodedRows(json: unknown, errorOf: DocumentErrorOf): string[] {
    if (!Array.isArray(json) || !json.every(row => typeof row === "string")) throw errorOf(ROWS_KEY, "an array of strings", json);
    return json as string[];
}

function decodedColor(json: unknown, index: number, errorOf: DocumentErrorOf): SpritePatternColor {
    const key = `${PALETTE_KEY}[${index}]`;
    if (!isSceneJsonObject(json)) throw errorOf(key, `an object with "${CHAR_KEY}" and "${RGB_KEY}"`, json);
    const char = json[CHAR_KEY];
    if (typeof char !== "string") throw errorOf(`${key}.${CHAR_KEY}`, "a string", char);
    const rgb = rgbOfHexColorText(json[RGB_KEY]);
    if (rgb === undefined) throw errorOf(`${key}.${RGB_KEY}`, HEX_COLOR_EXPECTATION, json[RGB_KEY]);
    return new SpritePatternColor(char, rgb);
}

export function decodeSpritePatternJson(json: SceneJsonObject, errorOf: DocumentErrorOf): SpritePatternSource {
    const rows = decodedRows(json[ROWS_KEY], errorOf);
    const palette = json[PALETTE_KEY];
    if (!Array.isArray(palette)) throw errorOf(PALETTE_KEY, "an array", palette);
    return {rows, palette: palette.map((color, index) => decodedColor(color, index, errorOf)), ...pixelsPerUnitMember(decodePixelsPerUnit(json, errorOf))};
}

export function encodeSpritePatternJson(pattern: SpritePatternSource): SceneJsonObject {
    return {
        [ROWS_KEY]: [...pattern.rows],
        [PALETTE_KEY]: pattern.palette.map(color => ({[CHAR_KEY]: color.char, [RGB_KEY]: hexColorText(color.rgb)})),
        ...pixelsPerUnitMember(pattern.pixelsPerUnit),
    };
}

export function spritePatternFileJson(pattern: SpritePatternSource): SceneJsonObject {
    return {format: SPRITE_PATTERN_FILE_FORMAT, version: SPRITE_PATTERN_FILE_VERSION, ...encodeSpritePatternJson(pattern)};
}

export function spritePatternFileText(document: SceneJsonObject): string {
    return documentFileText(document);
}

export function spritePatternJsonOf(source: unknown, path?: string): SceneJsonObject {
    return versionedDocumentJson(source, documentLabel(DOCUMENT_KIND, path), SPRITE_PATTERN_FILE_FORMAT, SPRITE_PATTERN_FILE_VERSION);
}

export function parseSpritePatternFile(source: unknown, path?: string): SpritePatternSource {
    const json = spritePatternJsonOf(source, path);
    return decodeSpritePatternJson(json, documentErrorOf(documentLabel(DOCUMENT_KIND, path)));
}
