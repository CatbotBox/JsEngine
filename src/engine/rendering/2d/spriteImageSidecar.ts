import type {FileSource} from "../../platform/platform";
import {documentErrorOf, documentFileText, documentLabel, versionedDocumentJson} from "../../scene/sceneDocument";
import {DEFAULT_PIXELS_PER_UNIT, decodePixelsPerUnit, PIXELS_PER_UNIT_KEY} from "./pixelsPerUnit";

export const SPRITE_IMAGE_SIDECAR_FORMAT = "jsengine-sprite-image";
export const SPRITE_IMAGE_SIDECAR_VERSION = 1;
export const SPRITE_IMAGE_SIDECAR_SUFFIX = ".sprite.json";

const DOCUMENT_KIND = "Sprite image settings";

export interface SpriteImageSidecar {
    readonly pixelsPerUnit: number;
}

export function isSpriteImageSidecarFile(path: string): boolean {
    return path.toLowerCase().endsWith(SPRITE_IMAGE_SIDECAR_SUFFIX);
}

export function spriteImageSidecarPathOf(imagePath: string): string {
    return imagePath + SPRITE_IMAGE_SIDECAR_SUFFIX;
}

export function parseSpriteImageSidecar(source: unknown, path?: string): SpriteImageSidecar {
    const label = documentLabel(DOCUMENT_KIND, path);
    const json = versionedDocumentJson(source, label, SPRITE_IMAGE_SIDECAR_FORMAT, SPRITE_IMAGE_SIDECAR_VERSION);
    return {pixelsPerUnit: decodePixelsPerUnit(json, documentErrorOf(label))};
}

export function serializeSpriteImageSidecar(sidecar: SpriteImageSidecar): string {
    return documentFileText({format: SPRITE_IMAGE_SIDECAR_FORMAT, version: SPRITE_IMAGE_SIDECAR_VERSION, [PIXELS_PER_UNIT_KEY]: sidecar.pixelsPerUnit});
}

export function pixelsPerUnitOfImageFile(imagePath: string, files: FileSource): number {
    const sidecar = spriteImageSidecarPathOf(imagePath);
    return files.exists(sidecar) ? parseSpriteImageSidecar(files.readText(sidecar), sidecar).pixelsPerUnit : DEFAULT_PIXELS_PER_UNIT;
}
