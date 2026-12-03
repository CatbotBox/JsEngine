import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {codePointCount, storeCodePoints} from "../text/codePoints";
import {boundaryNearUnits, glyphIndexAtUnits, glyphOffsets, offsetsWidth} from "../text/glyphOffsets";
import {wholeColumnsIn} from "../text/textColumns";
import {composedCaretIndex, composedText, isComposing} from "../text/textComposition";
import type {TextEditing} from "../text/textEditing";
import {clampedFieldScroll, revealedFieldScroll} from "../text/textFieldGeometry";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiEvents} from "../input/uiEvents";
import type {UiEventType} from "../input/uiEvents";
import {UiInteractable} from "../input/uiInteractable";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {pointerUnitsFrom} from "../input/uiPointerUnits";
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
    private readonly _codePoints: number[] = [];
    private readonly _offsets: number[] = [];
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
        state.caretIndex = editing.caret;
        state.anchorIndex = editing.anchor;
        state.scrollUnits = this.focused() ? this.revealedScroll(state, editing) : NO_SCROLL;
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

    public caretIndexAt(x: number): number {
        const offsets = glyphOffsets(this._editing!.codePoints, this.metrics(), this._offsets);
        return boundaryNearUnits(offsets, this.pointerUnits(x, offsets));
    }

    public glyphIndexAt(x: number): number {
        const offsets = glyphOffsets(this._editing!.codePoints, this.metrics(), this._offsets);
        return glyphIndexAtUnits(offsets, this.pointerUnits(x, offsets));
    }

    private pointerUnits(x: number, offsets: readonly number[]): number {
        const content = this.measureContent();
        const scroll = clampedFieldScroll(this._state!.scrollUnits, offsetsWidth(offsets), wholeColumnsIn(content.width), this.metrics().caretUnits);
        return pointerUnitsFrom(this._world, this._entity, content.left, x) + scroll;
    }

    private revealedScroll(state: UiTextFieldState, editing: TextEditing): number {
        const metrics = this.metrics();
        const composing = isComposing(state);
        if (composing) storeCodePoints(composedText(editing.text, state), this._codePoints);
        const offsets = glyphOffsets(composing ? this._codePoints : editing.codePoints, metrics, this._offsets);
        const caret = offsets[composing ? composedCaretIndex(state) : editing.caret];
        return revealedFieldScroll(state.scrollUnits, caret, offsetsWidth(offsets), wholeColumnsIn(this.measureContent().width), metrics.caretUnits);
    }

    private metrics(): UiTextMetrics {
        return COLUMN_METRICS;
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
