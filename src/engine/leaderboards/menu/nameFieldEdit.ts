import type {Entity, World} from "../../core";
import {PLAYER_NAME_MAX_CHARACTERS, typedPlayerName} from "../../online/playerName";
import {codePointCount} from "../../ui/text/codePoints";
import {COLLAPSE_SELECTION} from "../../ui/text/textEditing";
import type {TextEditing} from "../../ui/text/textEditing";
import {UNLIMITED_LENGTH} from "../../ui/text/textLength";
import {UiTextField} from "../../ui/textField/uiTextField";
import {UiTextFieldEdit} from "../../ui/textField/uiTextFieldEdit";

export const SPACE = " ";

const FIRST_CHARACTER = 0;
const NOTHING = "";
const NO_ROOM = 0;
const ENDS_BEFORE_WORD = /(^|[ .-])$/u;

function firstCharacters(text: string, count: number): string {
    return [...text].slice(FIRST_CHARACTER, count).join(NOTHING);
}

function keepAllowed(editing: TextEditing): void {
    const {text, caret, length} = editing;
    if (typedPlayerName(text) === text) return;
    const room = Math.max(NO_ROOM, PLAYER_NAME_MAX_CHARACTERS - (length - caret));
    const beforeCaret = firstCharacters(text, caret), kept = firstCharacters(typedPlayerName(beforeCaret), room);
    editing.revertTo(typedPlayerName(kept + text.slice(beforeCaret.length)));
    editing.placeCaretAt(codePointCount(kept), COLLAPSE_SELECTION);
}

function edited(world: World, field: Entity, change: (editing: TextEditing) => void): boolean {
    const edit = new UiTextFieldEdit(world), editing = edit.open(field);
    if (editing === undefined) return false;
    const before = editing.text;
    change(editing);
    keepAllowed(editing);
    const changed = editing.text !== before;
    edit.close();
    return changed;
}

export function beginName(field: UiTextField, name: string): void {
    field.text = name;
    field.maxLength = UNLIMITED_LENGTH;
    field.selectOnFocus = false;
}

export function keepNameAllowed(world: World, field: Entity): void {
    const text = world.entityManager.getComponent<UiTextField>(field, UiTextField)?.text ?? NOTHING;
    if (typedPlayerName(text) !== text) edited(world, field, keepAllowed);
}

export function typeIntoName(world: World, field: Entity, text: string): boolean {
    return edited(world, field, editing => editing.insert(text));
}

export function typeLetterIntoName(world: World, field: Entity, letter: string): boolean {
    return edited(world, field, editing => {
        const startsWord = ENDS_BEFORE_WORD.test(firstCharacters(editing.text, editing.selectionStart));
        editing.insert(startsWord ? letter.toUpperCase() : letter.toLowerCase());
    });
}

export function deleteFromName(world: World, field: Entity): boolean {
    return edited(world, field, editing => editing.backspace());
}
