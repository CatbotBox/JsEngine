import type {MoveCode} from "../network/serverIdentity";
import {hashTextOf, randomBytes} from "./playerCredential";

export const MOVE_CODE_LENGTH = 8;

const CODE_CHARACTERS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const GROUP_LENGTH = 4;
const GROUP_SEPARATOR = "-";
const OTHER_CHARACTERS = /[^0-9A-Z]/g;
const MS_PER_MINUTE = 60_000;

interface KeptMove {
    readonly tag: string;
    readonly endsAtMs: number;
}

export function plainMoveCode(written: string): string {
    return written.toUpperCase().replace(OTHER_CHARACTERS, "");
}

export function shownMoveCode(code: string): string {
    return `${code.slice(0, GROUP_LENGTH)}${GROUP_SEPARATOR}${code.slice(GROUP_LENGTH)}`;
}

export class MoveCodes {
    private readonly moveByCodeHash = new Map<string, KeptMove>();
    private readonly validMs: number;

    public constructor(private readonly now: () => number, validMinutes: number) {
        this.validMs = validMinutes * MS_PER_MINUTE;
    }

    public newCodeFor(tag: string): MoveCode {
        for (const [hash, move] of this.moveByCodeHash) if (move.tag === tag || this.hasEnded(move)) this.moveByCodeHash.delete(hash);
        const code = [...randomBytes(MOVE_CODE_LENGTH)].map(byte => CODE_CHARACTERS[byte % CODE_CHARACTERS.length]).join("");
        this.moveByCodeHash.set(hashTextOf(code), {tag, endsAtMs: this.now() + this.validMs});
        return {code: shownMoveCode(code), validMs: this.validMs};
    }

    public take(written: string): string | undefined {
        const hash = hashTextOf(plainMoveCode(written)), move = this.moveByCodeHash.get(hash);
        if (move === undefined) return undefined;
        this.moveByCodeHash.delete(hash);
        return this.hasEnded(move) ? undefined : move.tag;
    }

    private hasEnded({endsAtMs}: KeptMove): boolean {
        return this.now() >= endsAtMs;
    }
}
