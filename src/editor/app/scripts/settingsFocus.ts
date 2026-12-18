import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {COLLAPSE_SELECTION, EXTEND_SELECTION, UiFocus, UiState, UiTextFieldState} from "@jsengine/engine/ui";
import type {UiTreeBuilder} from "./uiTreeBuilder";

interface TextSelection {
    readonly anchor: number;
    readonly caret: number;
}

interface HeldFocus {
    readonly name: string;
    readonly visible: boolean;
    readonly selectionOrNone: TextSelection | undefined;
}

interface PendingSelection {
    readonly field: Entity;
    readonly selection: TextSelection;
}

export class SettingsFocusKeeper {
    private _held: HeldFocus | undefined;
    private _pendingSelection: PendingSelection | undefined;

    public hold(world: World): void {
        this._held = undefined;
        this._pendingSelection = undefined;
        const focus = world.resources.tryGet(UiFocus);
        const focused = focus?.focused ?? NULL_ENTITY;
        if (focus === undefined || focused === NULL_ENTITY) return;
        const name = world.entityManager.nameOf(focused);
        if (name === undefined) return;
        const state = world.entityManager.getComponent<UiTextFieldState>(focused, UiTextFieldState);
        const editing = state?.editing;
        const selectionOrNone = state === undefined ? undefined : {anchor: editing?.anchor ?? state.anchorIndex, caret: editing?.caret ?? state.caretIndex};
        this._held = {name, visible: focus.focusVisible, selectionOrNone};
    }

    public regainIn(world: World, tree: UiTreeBuilder): void {
        const held = this._held;
        this._held = undefined;
        const focus = world.resources.tryGet(UiFocus);
        if (held === undefined || focus === undefined || focus.focused !== NULL_ENTITY) return;
        const rebuilt = tree.entityNamed(held.name);
        if (rebuilt === undefined) return;
        focus.focus(rebuilt, held.visible);
        if (held.selectionOrNone !== undefined) this._pendingSelection = {field: rebuilt, selection: held.selectionOrNone};
    }

    public restoreSelection(world: World): void {
        const pending = this._pendingSelection;
        if (pending === undefined) return;
        const {entityManager, resources} = world;
        if (resources.tryGet(UiFocus)?.focused !== pending.field) {
            this._pendingSelection = undefined;
            return;
        }
        if (!entityManager.exists(pending.field) || entityManager.getComponent<UiState>(pending.field, UiState)?.focused !== true) return;
        this._pendingSelection = undefined;
        const state = entityManager.getComponent<UiTextFieldState>(pending.field, UiTextFieldState);
        const editing = state?.editing;
        if (state === undefined || editing === undefined) return;
        editing.placeCaretAt(pending.selection.anchor, COLLAPSE_SELECTION);
        editing.placeCaretAt(pending.selection.caret, EXTEND_SELECTION);
        state.anchorIndex = editing.anchor;
        state.caretIndex = editing.caret;
    }
}
