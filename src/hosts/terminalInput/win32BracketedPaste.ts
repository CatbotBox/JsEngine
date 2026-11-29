import type {Win32KeyRecord} from "./win32InputMode";

const ESCAPE_CHARACTER = 0x1b;
const LEFT_BRACKET_CHARACTER = 0x5b;
const DIGIT_TWO_CHARACTER = 0x32;
const DIGIT_ZERO_CHARACTER = 0x30;
const DIGIT_ONE_CHARACTER = 0x31;
const TILDE_CHARACTER = 0x7e;
const PASTE_START_CHARACTERS: readonly number[] = [ESCAPE_CHARACTER, LEFT_BRACKET_CHARACTER, DIGIT_TWO_CHARACTER, DIGIT_ZERO_CHARACTER, DIGIT_ZERO_CHARACTER, TILDE_CHARACTER];
const PASTE_END_CHARACTERS: readonly number[] = [ESCAPE_CHARACTER, LEFT_BRACKET_CHARACTER, DIGIT_TWO_CHARACTER, DIGIT_ZERO_CHARACTER, DIGIT_ONE_CHARACTER, TILDE_CHARACTER];
const NO_VIRTUAL_KEY = 0;
const NO_CHARACTER = 0;
const VK_MENU = 0x12;
const NOTHING_PASTED = "";

function isMarkerRecord(record: Win32KeyRecord): boolean {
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

    public constructor(private readonly onKeyRecord: (record: Win32KeyRecord) => void, private readonly onPaste: (text: string) => void) {
    }

    public read(record: Win32KeyRecord): void {
        if (!this.continuesMarker(record)) {
            this.releaseHeld();
            if (!this.continuesMarker(record)) {
                this.deliver(record);
                return;
            }
        }
        this.held.push(record);
        if (this.held.length === PASTE_START_CHARACTERS.length) this.completeMarker();
    }

    public reset(): void {
        this.held.length = 0;
        this.pasting = false;
        this.text = NOTHING_PASTED;
    }

    private continuesMarker(record: Win32KeyRecord): boolean {
        const marker = this.pasting ? PASTE_END_CHARACTERS : PASTE_START_CHARACTERS;
        return isMarkerRecord(record) && record.character === marker[this.held.length];
    }

    private completeMarker(): void {
        this.held.length = 0;
        if (!this.pasting) {
            this.pasting = true;
            return;
        }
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
