import {createHash} from "crypto";

const HASH_ALGORITHM = "sha256";
const BACKGROUND_HASH_ALGORITHM = "SHA-256";
const VERSION_DIGITS = 16;

export function fileVersionOf(bytes: Uint8Array): string {
    return createHash(HASH_ALGORITHM).update(bytes).digest("hex").slice(0, VERSION_DIGITS);
}

export async function fileVersionInBackground(bytes: Uint8Array): Promise<string> {
    return Buffer.from(await crypto.subtle.digest(BACKGROUND_HASH_ALGORITHM, bytes as Uint8Array<ArrayBuffer>)).toString("hex").slice(0, VERSION_DIGITS);
}
