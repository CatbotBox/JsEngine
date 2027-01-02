import {sha256} from "../util/sha256";

export const PLAYER_KEY_BYTES = 16;
export const PLAYER_TAG_BYTES = 16;
export const PLAYER_NONCE_BYTES = 16;
export const PLAYER_HASH_BYTES = 32;

const HASH_BLOCK_BYTES = 64;
const INNER_PAD = 0x36;
const OUTER_PAD = 0x5c;
const SECRET_PURPOSE = "jsengine player secret|";
const VERIFIER_PURPOSE = "jsengine player verifier|";
const TAG_PURPOSE = "jsengine player tag|";
const PROOF_PURPOSE = "jsengine player proof|";
const ID_PURPOSE = "jsengine player id|";
const PLAYER_ID_BYTES = 16;
const HEXADECIMAL = 16;
const HEX_DIGITS_PER_BYTE = 2;
const ID_CHARACTERS = "0123456789abcdefghjkmnpqrstvwxyz";
const ID_CHARACTER_BITS = 5;
const ID_CHARACTER_MASK = 31;
const BITS_PER_BYTE = 8;
const NO_DIFFERENCE = 0;

export interface PlayerCredential {
    readonly secret: Uint8Array;
    readonly verifier: Uint8Array;
    readonly tag: Uint8Array;
}

function joined(...parts: readonly Uint8Array[]): Uint8Array {
    const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let offset = 0;
    for (const part of parts) {
        bytes.set(part, offset);
        offset += part.length;
    }
    return bytes;
}

function textBytes(text: string): Uint8Array {
    return new TextEncoder().encode(text);
}

function hashOf(purpose: string, bytes: Uint8Array): Uint8Array {
    return sha256(joined(textBytes(purpose), bytes));
}

function keyedHashOf(key: Uint8Array, message: Uint8Array): Uint8Array {
    const padded = new Uint8Array(HASH_BLOCK_BYTES);
    padded.set(key);
    return sha256(joined(padded.map(byte => byte ^ OUTER_PAD), sha256(joined(padded.map(byte => byte ^ INNER_PAD), message))));
}

function maskOf(verifier: Uint8Array, nonce: Uint8Array): Uint8Array {
    return keyedHashOf(verifier, joined(textBytes(PROOF_PURPOSE), nonce));
}

function combined(a: Uint8Array, b: Uint8Array): Uint8Array {
    return a.map((byte, index) => byte ^ b[index]);
}

export function randomBytes(count: number): Uint8Array {
    return crypto.getRandomValues(new Uint8Array(count));
}

export function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
    if (a.length !== b.length) return false;
    let difference = NO_DIFFERENCE;
    for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
    return difference === NO_DIFFERENCE;
}

export function hexOf(bytes: Uint8Array): string {
    return [...bytes].map(byte => byte.toString(HEXADECIMAL).padStart(HEX_DIGITS_PER_BYTE, "0")).join("");
}

export function bytesOfHex(hex: string): Uint8Array {
    return Uint8Array.from({length: hex.length / HEX_DIGITS_PER_BYTE}, (_, index) => Number.parseInt(hex.slice(index * HEX_DIGITS_PER_BYTE, (index + 1) * HEX_DIGITS_PER_BYTE), HEXADECIMAL));
}

export function serverNameOf(serverUrl: string): string {
    const {protocol, host} = new URL(serverUrl);
    return `${protocol}//${host}`.toLowerCase();
}

export function playerCredentialFor(key: Uint8Array, serverUrl: string): PlayerCredential {
    const secret = keyedHashOf(key, textBytes(SECRET_PURPOSE + serverNameOf(serverUrl))), verifier = hashOf(VERIFIER_PURPOSE, secret);
    return {secret, verifier, tag: playerTagOf(verifier)};
}

export function playerTagOf(verifier: Uint8Array): Uint8Array {
    return hashOf(TAG_PURPOSE, verifier).slice(0, PLAYER_TAG_BYTES);
}

export function playerProofOf({secret, verifier}: PlayerCredential, nonce: Uint8Array): Uint8Array {
    return combined(secret, maskOf(verifier, nonce));
}

export function provesPlayer(proof: Uint8Array, verifier: Uint8Array, nonce: Uint8Array): boolean {
    return proof.length === PLAYER_HASH_BYTES && sameBytes(hashOf(VERIFIER_PURPOSE, combined(proof, maskOf(verifier, nonce))), verifier);
}

export function firstPlayerIdOf(tag: Uint8Array): string {
    let text = "", bits = 0, bitCount = 0;
    for (const byte of hashOf(ID_PURPOSE, tag).subarray(0, PLAYER_ID_BYTES)) {
        bits = bits << BITS_PER_BYTE | byte;
        bitCount += BITS_PER_BYTE;
        while (bitCount >= ID_CHARACTER_BITS) {
            bitCount -= ID_CHARACTER_BITS;
            text += ID_CHARACTERS[bits >> bitCount & ID_CHARACTER_MASK];
        }
        bits &= (1 << bitCount) - 1;
    }
    return text + ID_CHARACTERS[bits << ID_CHARACTER_BITS - bitCount & ID_CHARACTER_MASK];
}

export function hashTextOf(text: string): string {
    return hexOf(sha256(textBytes(text)));
}
