import {Key, keyForCharacter} from "../../engine/input";
import type {CharacterKey} from "../../engine/input";
import type {DecodedKey} from "./ansiKeyDecoder";
import {isPrintableCodePoint} from "./keyReport";

const UNSHIFTED = false;
const NAMED_KEYS: readonly (readonly [string, Key])[] = [
    ["up", Key.Up], ["down", Key.Down], ["left", Key.Left], ["right", Key.Right],
    ["return", Key.Enter], ["enter", Key.Enter], ["tab", Key.Tab], ["escape", Key.Escape], ["space", Key.Space],
    ["backspace", Key.Backspace], ["delete", Key.Delete], ["insert", Key.Insert],
    ["home", Key.Home], ["end", Key.End], ["pageup", Key.PageUp], ["pagedown", Key.PageDown],
    ["f1", Key.F1], ["f2", Key.F2], ["f3", Key.F3], ["f4", Key.F4], ["f5", Key.F5], ["f6", Key.F6],
    ["f7", Key.F7], ["f8", Key.F8], ["f9", Key.F9], ["f10", Key.F10], ["f11", Key.F11], ["f12", Key.F12],
];
const KEY_BY_DECODED_NAME: ReadonlyMap<string, CharacterKey> =
    new Map(NAMED_KEYS.map(([name, key]) => [name, {key, shift: UNSHIFTED}]));

export function decodedKeyOf(decoded: DecodedKey): CharacterKey | undefined {
    if (decoded.name === undefined) return keyForCharacter(decoded.sequence);
    return KEY_BY_DECODED_NAME.get(decoded.name) ?? keyForCharacter(decoded.name);
}

export function typedText(decoded: DecodedKey): string | undefined {
    if (decoded.ctrl || decoded.alt) return undefined;
    const sequence = decoded.sequence;
    const codePoint = sequence.codePointAt(0);
    if (codePoint === undefined || String.fromCodePoint(codePoint).length !== sequence.length) return undefined;
    if (!isPrintableCodePoint(codePoint)) return undefined;
    return sequence;
}
