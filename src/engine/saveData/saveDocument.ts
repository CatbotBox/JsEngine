export interface SaveDocument<T> {
    readonly key: string;
    readonly version: number;

    fallback(): T;

    read(data: unknown, storedVersion: number): T | undefined;

    write?(value: T): unknown;
}

export interface SavedEnvelope {
    readonly version: number;
    readonly data: unknown;
}

export const SAVE_DOCUMENT_FORMAT = "jsengine-save";

const FIRST_VERSION = 1;

interface EnvelopeJson {
    readonly format?: unknown;
    readonly version?: unknown;
    readonly data?: unknown;
}

function isEnvelopeJson(value: unknown): value is EnvelopeJson {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isSaveDocumentVersion(version: unknown): version is number {
    return typeof version === "number" && Number.isInteger(version) && version >= FIRST_VERSION;
}

export function saveDocumentText(version: number, data: unknown): string {
    if (!isSaveDocumentVersion(version)) throw new Error(`Save document version ${version} is not a whole number from ${FIRST_VERSION} up`);
    return JSON.stringify({format: SAVE_DOCUMENT_FORMAT, version, data});
}

export function savedEnvelopeOf(text: string): SavedEnvelope | undefined {
    let parsed: unknown;
    try {
        parsed = JSON.parse(text);
    } catch {
        return undefined;
    }
    if (!isEnvelopeJson(parsed) || parsed.format !== SAVE_DOCUMENT_FORMAT || !isSaveDocumentVersion(parsed.version)) return undefined;
    return {version: parsed.version, data: parsed.data};
}
