import type {FileSource} from "../../platform/platform";
import {migrateDocumentJson} from "../../scene/documentMigrations";
import type {DocumentMigrations} from "../../scene/documentMigrations";
import {describeJson, isSceneJsonObject} from "../../scene/sceneDocument";
import type {SceneJsonObject} from "../../scene/sceneDocument";
import {DEFAULT_PIXELS_PER_UNIT, decodePixelsPerUnit, PIXELS_PER_UNIT_KEY} from "./pixelsPerUnit";

export const SPRITE_IMAGE_SIDECAR_FORMAT = "jsengine-sprite-image";
export const SPRITE_IMAGE_SIDECAR_VERSION = 1;
export const SPRITE_IMAGE_SIDECAR_SUFFIX = ".sprite.json";
export const SPRITE_IMAGE_SIDECAR_MIGRATIONS: DocumentMigrations = {currentVersion: SPRITE_IMAGE_SIDECAR_VERSION, steps: []};

const FILE_TEXT_INDENT_SPACES = 2;
const FILE_TEXT_END = "\n";

export interface SpriteImageSidecar {
    readonly pixelsPerUnit: number;
}

export function isSpriteImageSidecarFile(path: string): boolean {
    return path.toLowerCase().endsWith(SPRITE_IMAGE_SIDECAR_SUFFIX);
}

export function spriteImageSidecarPathOf(imagePath: string): string {
    return imagePath + SPRITE_IMAGE_SIDECAR_SUFFIX;
}

function sidecarLabel(path: string | undefined): string {
    return path === undefined ? "Sprite image settings" : `Sprite image settings "${path}"`;
}

function sidecarError(path: string | undefined, key: string, expectation: string, actual: unknown): Error {
    return new Error(`${sidecarLabel(path)}: ${key} must be ${expectation}, got ${describeJson(actual)}`);
}

export function migrateSpriteImageSidecarJson(source: unknown, path?: string): SceneJsonObject {
    let value: unknown;
    try {
        value = typeof source === "string" ? JSON.parse(source) as unknown : source;
    } catch (error) {
        throw new Error(`${sidecarLabel(path)} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
    }
    if (!isSceneJsonObject(value)) throw sidecarError(path, "the document", "an object", value);
    if (value.format !== SPRITE_IMAGE_SIDECAR_FORMAT) throw sidecarError(path, "format", JSON.stringify(SPRITE_IMAGE_SIDECAR_FORMAT), value.format);
    const version = value.version;
    if (typeof version !== "number" || !Number.isSafeInteger(version)) throw sidecarError(path, "version", "a whole number", version);
    return migrateDocumentJson(value, version, SPRITE_IMAGE_SIDECAR_MIGRATIONS, sidecarLabel(path));
}

export function parseSpriteImageSidecar(source: unknown, path?: string): SpriteImageSidecar {
    const migrated = migrateSpriteImageSidecarJson(source, path);
    return {pixelsPerUnit: decodePixelsPerUnit(migrated, (key, expectation, actual) => sidecarError(path, key, expectation, actual))};
}

export function spriteImageSidecarText(document: SceneJsonObject): string {
    return JSON.stringify(document, null, FILE_TEXT_INDENT_SPACES) + FILE_TEXT_END;
}

export function serializeSpriteImageSidecar(sidecar: SpriteImageSidecar): string {
    return spriteImageSidecarText({format: SPRITE_IMAGE_SIDECAR_FORMAT, version: SPRITE_IMAGE_SIDECAR_VERSION, [PIXELS_PER_UNIT_KEY]: sidecar.pixelsPerUnit});
}

export function pixelsPerUnitOfImageFile(imagePath: string, files: FileSource): number {
    const sidecar = spriteImageSidecarPathOf(imagePath);
    return files.exists(sidecar) ? parseSpriteImageSidecar(files.readText(sidecar), sidecar).pixelsPerUnit : DEFAULT_PIXELS_PER_UNIT;
}
