import type {Win32KeyRecord} from "./win32InputMode";

const ESCAPE_CHARACTER = 0x1b;
const LEFT_BRACKET_CHARACTER = 0x5b;
const DIGIT_TWO_CHARACTER = 0x32;
const DIGIT_ZERO_CHARACTER = 0x30;
const DIGIT_ONE_CHARACTER = 0x31;
const TILDE_CHARACTER = 0x7e;
const SPACE_CHARACTER = 0x20;
const FIRST_FINAL_CHARACTER = 0x40;
const CSI_CHARACTERS: readonly number[] = [ESCAPE_CHARACTER, LEFT_BRACKET_CHARACTER];
const PASTE_START_CHARACTERS: readonly number[] = [...CSI_CHARACTERS, DIGIT_TWO_CHARACTER, DIGIT_ZERO_CHARACTER, DIGIT_ZERO_CHARACTER, TILDE_CHARACTER];
const PASTE_END_CHARACTERS: readonly number[] = [...CSI_CHARACTERS, DIGIT_TWO_CHARACTER, DIGIT_ZERO_CHARACTER, DIGIT_ONE_CHARACTER, TILDE_CHARACTER];
const PASTE_START = String.fromCharCode(...PASTE_START_CHARACTERS);
const MAX_SPELLED_SEQUENCE_LENGTH = 64;
const NO_VIRTUAL_KEY = 0;
const NO_CHARACTER = 0;
const VK_MENU = 0x12;
const NOTHING_PASTED = "";

function isSpelledRecord(record: Win32KeyRecord): boolean {
    return record.virtualKey === NO_VIRTUAL_KEY && record.down;
}

function pastedText(record: Win32KeyRecord): string {
    const altNumpadResult = record.virtualKey === VK_MENU && !record.down;
    const typesCharacter = record.character !== NO_CHARACTER && (record.down || altNumpadResult);
    return typesCharacter ? String.fromCharCode(record.character).repeat(record.repeatCount) : NOTHING_PASTED;
}

export class Win32BracketedPaste {
    private readonly held: Win32KeyRecord[] = [];
    private pasting = false;
    private text = NOTHING_PASTED;

    public constructor(
        private readonly onKeyRecord: (record: Win32KeyRecord) => void,
        private readonly onPaste: (text: string) => void,
        private readonly onSpelledSequence: (sequence: string) => boolean,
    ) {
    }

    public read(record: Win32KeyRecord): void {
        if (this.pasting) this.readPasted(record);
        else this.readTyped(record);
    }

    public reset(): void {
        this.held.length = 0;
        this.pasting = false;
        this.text = NOTHING_PASTED;
    }

    private readPasted(record: Win32KeyRecord): void {
        if (!this.continuesEndMarker(record)) {
            this.releaseHeld();
            if (!this.continuesEndMarker(record)) {
                this.deliver(record);
                return;
            }
        }
        this.held.push(record);
        if (this.held.length === PASTE_END_CHARACTERS.length) this.endPaste();
    }

    private readTyped(record: Win32KeyRecord): void {
        if (!this.continuesSequence(record)) {
            this.releaseHeld();
            if (!this.continuesSequence(record)) {
                this.deliver(record);
                return;
            }
        }
        this.held.push(record);
        if (this.held.length > CSI_CHARACTERS.length && record.character >= FIRST_FINAL_CHARACTER) this.completeSequence();
    }

    private continuesEndMarker(record: Win32KeyRecord): boolean {
        return isSpelledRecord(record) && record.character === PASTE_END_CHARACTERS[this.held.length];
    }

    private continuesSequence(record: Win32KeyRecord): boolean {
        if (!isSpelledRecord(record)) return false;
        const at = this.held.length;
        if (at < CSI_CHARACTERS.length) return record.character === CSI_CHARACTERS[at];
        return at < MAX_SPELLED_SEQUENCE_LENGTH && record.character >= SPACE_CHARACTER && record.character <= TILDE_CHARACTER;
    }

    private completeSequence(): void {
        const spelled = String.fromCharCode(...this.held.map(record => record.character));
        if (spelled === PASTE_START) {
            this.held.length = 0;
            this.pasting = true;
            return;
        }
        if (this.onSpelledSequence(spelled)) this.held.length = 0;
        else this.releaseHeld();
    }

    private endPaste(): void {
        const text = this.text;
        this.reset();
        if (text.length > 0) this.onPaste(text);
    }

    private releaseHeld(): void {
        if (this.held.length === 0) return;
        for (const record of this.held.splice(0)) this.deliver(record);
    }

    private deliver(record: Win32KeyRecord): void {
        if (this.pasting) this.text += pastedText(record);
        else this.onKeyRecord(record);
    }
}
