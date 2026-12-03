import {NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {offsetsWidth} from "../text/glyphOffsets";
import {wholeColumnsIn} from "../text/textColumns";
import type {TextEditing} from "../text/textEditing";
import {clampedFieldScroll, TEXT_FIELD_LINES} from "../text/textFieldGeometry";
import {COLUMN_METRICS} from "../text/textMetrics";
import {UiBox} from "../node/uiBox";
import {UiContentBox} from "../node/uiContentBox";
import {UiFocus} from "../input/uiFocus";
import {UiHost} from "../node/uiHost";
import type {UiClipboardHost, UiScreenRect, UiTextInputHost} from "../node/uiHost";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {UiTextField} from "./uiTextField";
import {fieldEditing} from "./uiTextFieldEditing";
import {shownCaretIndex, storeShownOffsets} from "./uiTextFieldShown";
import {UiTextFieldState} from "./uiTextFieldState";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiKeyboardSystem} from "../input/uiKeyboardSystem";
import type {SystemCtor} from "../../core/system";

const NO_COPY_TEXT = "";
const NO_SELECTION = -1;
const DEFAULT_SCALE = 1;
const TEXT_INPUT_INACTIVE = false;

class CaretRect implements UiScreenRect {
    public x = 0;
    public y = 0;
    public width = 0;
    public height = 0;

    public equals(other: UiScreenRect): boolean {
        return this.x === other.x && this.y === other.y && this.width === other.width && this.height === other.height;
    }

    public copyFrom(other: UiScreenRect): void {
        this.x = other.x;
        this.y = other.y;
        this.width = other.width;
        this.height = other.height;
    }
}

export class UiTextFieldHostSystem extends System {
    private readonly _content = new UiContentBox();
    private readonly _caret = new CaretRect();
    private readonly _sentCaret = new CaretRect();
    private readonly _codePoints: number[] = [];
    private readonly _offsets: number[] = [];
    private _host: UiHost | undefined;
    private _textInputActive = false;
    private _copyText = NO_COPY_TEXT;
    private _copiedFrom: TextEditing | undefined;
    private _copiedSource = NO_COPY_TEXT;
    private _copiedStart = NO_SELECTION;
    private _copiedEnd = NO_SELECTION;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiKeyboardSystem];
    }

    protected onCreate() {
        this.requireResourceForUpdate(UiHost);
        this.world.resources.getOrCreate(UiFocus);
    }

    onUpdate() {
        const host = this.world.resources.get(UiHost);
        if (host !== this._host) this.follow(host);
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        const state = this.editableFieldState(focused);
        this.pushCopyText(host.clipboard, state === undefined ? undefined : fieldEditing(state));
        const textInput = host.textInput;
        if (textInput === undefined) return;
        if (state !== undefined) this.measureCaret(focused, state);
        this.pushTextInput(textInput, state !== undefined);
    }

    override onDisable(): void {
        const host = this._host;
        if (host === undefined) return;
        this.pushCopyText(host.clipboard, undefined);
        if (host.textInput !== undefined) this.pushTextInput(host.textInput, TEXT_INPUT_INACTIVE);
    }

    private follow(host: UiHost): void {
        this._host = host;
        this._textInputActive = false;
        this._copyText = NO_COPY_TEXT;
        this._copiedFrom = undefined;
        this._copiedSource = NO_COPY_TEXT;
        this._copiedStart = this._copiedEnd = NO_SELECTION;
    }

    private editableFieldState(focused: Entity): UiTextFieldState | undefined {
        const entityManager = this.entityManager;
        if (focused === NULL_ENTITY || !entityManager.exists(focused) || !entityManager.isEnabled(focused)) return undefined;
        if (entityManager.getComponent<UiInteractable>(focused, UiInteractable)?.disabled === true) return undefined;
        if (!entityManager.hasComponent(focused, UiTextField) || !entityManager.hasComponent(focused, UiRect)) return undefined;
        return entityManager.getComponent<UiTextFieldState>(focused, UiTextFieldState);
    }

    private measureCaret(entity: Entity, state: Readonly<UiTextFieldState>): void {
        const entityManager = this.entityManager;
        const rect = entityManager.getComponent<UiRect>(entity, UiRect)!;
        const text = entityManager.getComponent<UiTextField>(entity, UiTextField)!.text;
        const layout = entityManager.getComponent<UiLayout>(entity, UiLayout);
        const content = this._content.measure(rect.x, rect.y, rect.width, rect.height, layout, entityManager.getComponent<UiBox>(entity, UiBox));
        const metrics = COLUMN_METRICS;
        const offsets = storeShownOffsets(text, state, metrics, this._codePoints, this._offsets);
        const scroll = clampedFieldScroll(state.scrollUnits, offsetsWidth(offsets), wholeColumnsIn(content.width), metrics.caretUnits);
        const scale = this.rootScaleOf(entity);
        const caret = this._caret;
        caret.x = (content.left + offsets[shownCaretIndex(text, state)] - scroll) * scale;
        caret.y = content.top * scale;
        caret.width = metrics.caretUnits * scale;
        caret.height = TEXT_FIELD_LINES * scale;
    }

    private rootScaleOf(entity: Entity): number {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        return node === NOT_IN_TREE ? DEFAULT_SCALE : tree!.rootScaleOf(node);
    }

    private pushCopyText(clipboard: UiClipboardHost | undefined, editing: TextEditing | undefined): void {
        if (clipboard?.nativeEvents !== true || clipboard.setCopyText === undefined) return;
        const source = editing?.text ?? NO_COPY_TEXT;
        const start = editing?.selectionStart ?? NO_SELECTION, end = editing?.selectionEnd ?? NO_SELECTION;
        const unchanged = editing === this._copiedFrom && source === this._copiedSource && start === this._copiedStart && end === this._copiedEnd;
        if (unchanged) return;
        this._copiedFrom = editing;
        this._copiedSource = source;
        this._copiedStart = start;
        this._copiedEnd = end;
        const copyText = editing?.selectedText ?? NO_COPY_TEXT;
        if (copyText === this._copyText) return;
        this._copyText = copyText;
        clipboard.setCopyText(copyText);
    }

    private pushTextInput(textInput: UiTextInputHost, active: boolean): void {
        if (!active) {
            if (!this._textInputActive) return;
            this._textInputActive = false;
            textInput.setActive(null);
            return;
        }
        const caret = this._caret, sent = this._sentCaret;
        if (this._textInputActive && caret.equals(sent)) return;
        this._textInputActive = true;
        sent.copyFrom(caret);
        textInput.setActive({caretRect: {x: caret.x, y: caret.y, width: caret.width, height: caret.height}});
    }
}
