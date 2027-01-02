import type {Entity, World} from "../../core";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {CodeEditing} from "./codeEditing";
import {NO_CARET, UiCodeAreaState} from "./uiCodeAreaState";

export function codeEditingOf(world: World, area: Entity): CodeEditing | undefined {
    const editing = world.entityManager.getComponent<UiTextFieldState>(area, UiTextFieldState)?.editing;
    return editing instanceof CodeEditing ? editing : undefined;
}

export function showCodeEditing(world: World, area: Entity, editing: CodeEditing): void {
    const {entityManager} = world, field = entityManager.getComponent<UiTextField>(area, UiTextField), fieldState = entityManager.getComponent<UiTextFieldState>(area, UiTextFieldState), state = entityManager.getComponent<UiCodeAreaState>(area, UiCodeAreaState);
    if (field === undefined || fieldState === undefined || state === undefined) return;
    const {text} = editing;
    fieldState.editing = editing;
    fieldState.syncedText = text;
    fieldState.committedText = text;
    fieldState.caretIndex = editing.caret;
    fieldState.anchorIndex = editing.anchor;
    if (field.text !== text) field.text = text;
    state.revealedCaret = NO_CARET;
}
