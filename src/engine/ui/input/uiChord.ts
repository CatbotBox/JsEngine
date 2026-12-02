import type {KeyDownEvent, Modifiers} from "../../input/inputEvent";
import {Key} from "../../input/key";

export interface UiChord extends Modifiers {
    readonly key: Key;
}

interface ChordModifiers {
    ctrl: boolean;
    alt: boolean;
    shift: boolean;
    meta: boolean;
}

const CHORD_SEPARATOR = "+";
const MODIFIER_NAMES: readonly (keyof ChordModifiers)[] = ["ctrl", "alt", "shift", "meta"];

function isModifierName(name: string): name is keyof ChordModifiers {
    return (MODIFIER_NAMES as readonly string[]).includes(name);
}

export function chordMatches(chord: UiChord, event: KeyDownEvent): boolean {
    return chord.key === event.key && chord.ctrl === event.ctrl && chord.alt === event.alt && chord.shift === event.shift && chord.meta === event.meta;
}

export class UiChordParser {
    private readonly _parsed = new Map<string, UiChord>();
    private _keysByName: ReadonlyMap<string, Key> | undefined;

    public parse(chord: string): UiChord {
        let parsed = this._parsed.get(chord);
        if (parsed === undefined) {
            parsed = this.parseUncached(chord);
            this._parsed.set(chord, parsed);
        }
        return parsed;
    }

    private parseUncached(chord: string): UiChord {
        const modifiers: ChordModifiers = {ctrl: false, alt: false, shift: false, meta: false};
        let key: Key | undefined;
        for (const part of chord.split(CHORD_SEPARATOR)) {
            const name = part.trim().toLowerCase();
            if (isModifierName(name)) {
                modifiers[name] = true;
                continue;
            }
            const named = this.keysByName().get(name);
            if (named === undefined || key !== undefined) throw this.invalid(chord, name);
            key = named;
        }
        if (key === undefined) throw this.invalid(chord, "");
        return {key, ...modifiers};
    }

    private keysByName(): ReadonlyMap<string, Key> {
        if (this._keysByName !== undefined) return this._keysByName;
        const keys = new Map<string, Key>();
        for (const [member, value] of Object.entries(Key)) {
            keys.set(member.toLowerCase(), value);
            keys.set(value, value);
        }
        this._keysByName = keys;
        return keys;
    }

    private invalid(chord: string, part: string): Error {
        const problem = part.length === 0 ? "names no key" : `has "${part}", which is not a key, or a second key`;
        return new Error(`UiShortcut chord "${chord}" ${problem}: write modifiers (ctrl, alt, shift, meta) then one Key name joined by "+", e.g. "ctrl+s" or "shift+F5"`);
    }
}
