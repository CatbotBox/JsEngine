import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {codePointCount} from "../text/codePoints";
import {wholeColumnsIn} from "../text/textColumns";
import {composedCaretColumn, composedColumns, isComposing} from "../text/textComposition";
import type {TextEditing} from "../text/textEditing";
import {clampedFieldScroll, revealedFieldScroll} from "../text/textFieldGeometry";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "../input/uiEvents";
import type {UiEventType} from "../input/uiEvents";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {pointerColumnsFrom} from "../input/uiPointerColumns";
import {UiState} from "../node/uiState";
import {UiTextField} from "./uiTextField";
import {fieldEditing} from "./uiTextFieldEditing";
import {UiTextFieldState} from "./uiTextFieldState";

const NO_POSITION = 0;
const NO_SCROLL = 0;
const NO_PREEDIT = "";
const NO_PREEDIT_CARET = 0;

export class UiTextFieldEdit {
    private readonly _content = new UiContentBox();
    private _entity: Entity = NULL_ENTITY;
    private _field: UiTextField | undefined;
    private _state: UiTextFieldState | undefined;
    private _editing: TextEditing | undefined;
    private _flushedText = "";

    public constructor(private readonly _world: World) {
    }

    public get field(): Readonly<UiTextField> {
        return this._field!;
    }

    public get disabled(): boolean {
        const entityManager = this._world.entityManager;
        return !entityManager.isEnabled(this._entity) || entityManager.getComponent<UiInteractable>(this._entity, UiInteractable)?.disabled === true;
    }

    public get dirty(): boolean {
        return this._editing!.text !== this._state!.committedText;
    }

    public get composing(): boolean {
        return isComposing(this._state!);
    }

    public compose(preedit: string, caret: number): void {
        const state = this._state!;
        state.preedit = preedit;
        state.preeditCaret = Math.min(Math.max(caret, NO_PREEDIT_CARET), codePointCount(preedit));
    }

    public endComposition(): void {
        this.compose(NO_PREEDIT, NO_PREEDIT_CARET);
    }

    public open(entity: Entity): TextEditing | undefined {
        const entityManager = this._world.entityManager;
        if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
        const field = entityManager.getComponent<UiTextField>(entity, UiTextField);
        const state = entityManager.getComponent<UiTextFieldState>(entity, UiTextFieldState);
        if (field === undefined || state === undefined) return undefined;
        this._entity = entity;
        this._field = field;
        this._state = state;
        const editing = fieldEditing(state);
        this._editing = editing;
        const text = field.text;
        if (state.syncedText !== text) {
            editing.reset(text);
            state.syncedText = text;
            state.committedText = text;
        }
        editing.maxLength = field.maxLength;
        this._flushedText = text;
        return editing;
    }

    public flush(): void {
        const state = this._state!, text = this._editing!.text;
        if (text === this._flushedText) return;
        this._flushedText = text;
        this._field!.text = text;
        state.syncedText = text;
        if (!this.changesReportedByWidget()) this.emit("change");
    }

    public close(): void {
        this.flush();
        const state = this._state!, editing = this._editing!;
        state.caretColumn = editing.caretColumn;
        state.anchorColumn = editing.anchorColumn;
        const composing = isComposing(state);
        const caret = composing ? composedCaretColumn(state) : editing.caretColumn;
        const columns = composing ? composedColumns(editing.columns, state) : editing.columns;
        state.scrollColumns = this.focused() ? revealedFieldScroll(state.scrollColumns, caret, columns, this.visibleColumns()) : NO_SCROLL;
        this._field = undefined;
        this._state = undefined;
        this._editing = undefined;
        this._entity = NULL_ENTITY;
    }

    public commit(): void {
        this._state!.committedText = this._editing!.text;
    }

    public submit(): void {
        this.flush();
        this.commit();
        this.emit("submit");
    }

    public cancel(): boolean {
        const state = this._state!;
        if (!this.dirty) return false;
        this._editing!.revertTo(state.committedText);
        this.flush();
        this.emit("cancel");
        return true;
    }

    public pointerColumn(x: number): number {
        const content = this.measureContent();
        const scroll = clampedFieldScroll(this._state!.scrollColumns, this._editing!.columns, wholeColumnsIn(content.width));
        return pointerColumnsFrom(this._world, this._entity, content.left, x) + scroll;
    }

    private visibleColumns(): number {
        return wholeColumnsIn(this.measureContent().width);
    }

    private measureContent(): UiContentBox {
        return measuredContentOf(this._world.entityManager, this._entity, this._content);
    }

    private focused(): boolean {
        return this._world.entityManager.getComponent<UiState>(this._entity, UiState)?.focused === true;
    }

    private changesReportedByWidget(): boolean {
        return this._world.resources.tryGet(UiKeyHandlers)?.reportsChangesOf(this._entity) === true;
    }

    private emit(type: UiEventType): void {
        this._world.resources.getOrCreate(UiEvents).emit(type, this._entity, this._entity, NO_POSITION, NO_POSITION);
    }
}
