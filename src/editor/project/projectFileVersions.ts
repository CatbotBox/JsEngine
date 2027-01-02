import {sha256} from "../../engine/util/sha256";

export type ProjectFileVersion = string;

export interface ProjectFileConflictBody {
    readonly error: string;
    readonly currentVersion: ProjectFileVersion | null;
}

const VERSION_DIGEST = "SHA-256";
const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;
const ENTITY_TAG_QUOTE = "\"";
const WEAK_ENTITY_TAG_PREFIX = "W/";

export const ETAG_HEADER = "ETag";
export const IF_MATCH_HEADER = "If-Match";

export class ProjectFileConflictError extends Error {
    public constructor(public readonly path: string, public readonly currentVersionOrNullIfMissing: ProjectFileVersion | null) {
        super(currentVersionOrNullIfMissing === null ? `${path} was removed on disk since it was loaded` : `${path} changed on disk since it was loaded`);
        this.name = "ProjectFileConflictError";
    }
}

export function projectFileBytes(contents: Uint8Array | string): Uint8Array {
    return typeof contents === "string" ? new TextEncoder().encode(contents) : contents;
}

async function digestOf(bytes: Uint8Array): Promise<Uint8Array> {
    const subtle = (globalThis.crypto as Partial<Crypto> | undefined)?.subtle;
    return subtle === undefined ? sha256(bytes) : new Uint8Array(await subtle.digest(VERSION_DIGEST, bytes.slice()));
}

export async function projectFileVersionOf(contents: Uint8Array | string): Promise<ProjectFileVersion> {
    const digest = await digestOf(projectFileBytes(contents));
    let hex = "";
    for (const byte of digest) hex += byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0");
    return hex;
}

export function entityTagOf(version: ProjectFileVersion): string {
    return ENTITY_TAG_QUOTE + version + ENTITY_TAG_QUOTE;
}

export function versionOfEntityTag(tag: string): ProjectFileVersion {
    const trimmed = tag.trim();
    const strong = trimmed.startsWith(WEAK_ENTITY_TAG_PREFIX) ? trimmed.slice(WEAK_ENTITY_TAG_PREFIX.length) : trimmed;
    const quoted = strong.length > ENTITY_TAG_QUOTE.length && strong.startsWith(ENTITY_TAG_QUOTE) && strong.endsWith(ENTITY_TAG_QUOTE);
    return quoted ? strong.slice(ENTITY_TAG_QUOTE.length, -ENTITY_TAG_QUOTE.length) : strong;
}

export function throwIfVersionDiffers(path: string, currentVersionOrNullIfMissing: ProjectFileVersion | null, expectedVersionOrAny: ProjectFileVersion | undefined): void {
    if (expectedVersionOrAny !== undefined && currentVersionOrNullIfMissing !== expectedVersionOrAny) {
        throw new ProjectFileConflictError(path, currentVersionOrNullIfMissing);
    }
}

export function isProjectFileConflictBody(value: unknown): value is ProjectFileConflictBody {
    if (typeof value !== "object" || value === null) return false;
    const body = value as Partial<ProjectFileConflictBody>;
    return typeof body.error === "string" && (body.currentVersion === null || typeof body.currentVersion === "string");
}
