import {createHash, X509Certificate} from "crypto";

export const SHA256_FINGERPRINT_BYTES = 32;
export const ELECTRON_FINGERPRINT_PREFIX = "sha256/";
export const FINGERPRINT_FORMS = "64 hex digits, optionally in colon-separated pairs as jsengine edit --share prints them, or sha256/<base64>";

const HEX_RADIX = 16;
const HEX_DIGITS_PER_BYTE = 2;
const FINGERPRINT_SEPARATOR = ":";
const IGNORED_FINGERPRINT_CHARACTERS = /[\s:]/g;
const HEX_TEXT = /^[0-9a-f]+$/i;
const BASE64 = "base64";
const HEX = "hex";
const SHA256 = "sha256";

function colonHexOf(bytes: Uint8Array): string {
    return [...bytes].map(byte => byte.toString(HEX_RADIX).padStart(HEX_DIGITS_PER_BYTE, "0").toUpperCase()).join(FINGERPRINT_SEPARATOR);
}

export function normalizedFingerprint(text: string): string | undefined {
    const trimmed = text.trim();
    if (trimmed.toLowerCase().startsWith(ELECTRON_FINGERPRINT_PREFIX)) {
        const bytes = Buffer.from(trimmed.slice(ELECTRON_FINGERPRINT_PREFIX.length), BASE64);
        return bytes.length === SHA256_FINGERPRINT_BYTES ? colonHexOf(bytes) : undefined;
    }
    const hex = trimmed.replace(IGNORED_FINGERPRINT_CHARACTERS, "");
    if (hex.length !== SHA256_FINGERPRINT_BYTES * HEX_DIGITS_PER_BYTE || !HEX_TEXT.test(hex)) return undefined;
    return colonHexOf(Buffer.from(hex, HEX));
}

export function derFingerprint(der: Uint8Array): string {
    return colonHexOf(createHash(SHA256).update(der).digest());
}

export function certificateFingerprint(certificatePem: string): string {
    return derFingerprint(new X509Certificate(certificatePem).raw);
}

export function sameFingerprint(a: string, b: string): boolean {
    const left = normalizedFingerprint(a);
    return left !== undefined && left === normalizedFingerprint(b);
}
