import {NULL_ENTITY, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {UiInteractable} from "../input/uiInteractable";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiHost} from "../node/uiHost";
import type {UiTextInputHost} from "../node/uiHost";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {storeCodePoints} from "../text/codePoints";
import {revealedFieldScroll, TEXT_FIELD_LINES} from "../text/textFieldGeometry";
import {visibleTextUnits} from "../text/textMetrics";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {shownCaretIndex, shownFieldText} from "../textField/uiTextFieldShown";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {lineOfIndex, storeLineStarts, unitsBeforeIndex, widestLineUnits} from "./textAreaLines";
import {revealedScrollRows, wholeRowsIn} from "./textAreaScroll";
import {UiTextArea} from "./uiTextArea";
import {UiTextAreaState} from "./uiTextAreaState";

const DEFAULT_SCALE = 1;
const NO_RECT = -1;

export class UiTextAreaCaretSystem extends System {
    private readonly _areas = this.createEntityQuery([UiTextArea]);
    private readonly _content = new UiContentBox();
    private readonly _codePoints: number[] = [];
    private readonly _starts: number[] = [];
    private _caretEntity: Entity = NULL_ENTITY;
    private _caretX = NO_RECT;
    private _caretY = NO_RECT;
    private _caretWidth = NO_RECT;
    private _caretHeight = NO_RECT;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._areas);
    }

    onUpdate() {
        const focused = this.world.resources.tryGet(UiFocus)?.focused ?? NULL_ENTITY;
        const entityManager = this.entityManager;
        const isArea = focused !== NULL_ENTITY && entityManager.exists(focused) && entityManager.hasComponent(focused, UiTextArea);
        const field = isArea ? entityManager.getComponent<UiTextField>(focused, UiTextField) : undefined;
        const fieldState = isArea ? entityManager.getComponent<UiTextFieldState>(focused, UiTextFieldState) : undefined;
        const area = isArea ? entityManager.getComponent<UiTextAreaState>(focused, UiTextAreaState) : undefined;
        if (field === undefined || fieldState === undefined || area === undefined) {
            this._caretEntity = NULL_ENTITY;
            return;
        }
        this.reveal(focused, field, fieldState, area);
    }

    private reveal(entity: Entity, field: Readonly<UiTextField>, fieldState: Readonly<UiTextFieldState>, area: UiTextAreaState): void {
        const metrics = uiTextMetricsOf(this.world), text = field.text;
        const content = measuredContentOf(this.entityManager, entity, this._content);
        storeCodePoints(shownFieldText(text, fieldState), this._codePoints);
        const codePoints = this._codePoints, starts = storeLineStarts(codePoints, this._starts);
        const caretIndex = shownCaretIndex(text, fieldState), caretLine = lineOfIndex(starts, caretIndex);
        const caretUnits = unitsBeforeIndex(codePoints, starts[caretLine], caretIndex, metrics);
        const visibleRows = wholeRowsIn(content.height);
        const scrollRows = revealedScrollRows(area.scrollRows, caretLine, starts.length, visibleRows);
        const scrollUnits = revealedFieldScroll(area.scrollUnits, caretUnits, widestLineUnits(codePoints, starts, metrics), visibleTextUnits(content.width, metrics), metrics.caretUnits);
        area.scrollRows = scrollRows;
        area.scrollUnits = scrollUnits;
        const textInput = this.world.resources.tryGet(UiHost)?.textInput;
        if (textInput === undefined || !this.editable(entity)) return;
        const scale = this.rootScaleOf(entity);
        this.pushCaret(textInput, entity, (content.left + caretUnits - scrollUnits) * scale, (content.top + caretLine - scrollRows) * scale, metrics.caretUnits * scale, TEXT_FIELD_LINES * scale);
    }

    private editable(entity: Entity): boolean {
        const entityManager = this.entityManager;
        return entityManager.isEnabled(entity) && entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled !== true;
    }

    private rootScaleOf(entity: Entity): number {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        const node = tree?.indexOf(entity) ?? NOT_IN_TREE;
        return node === NOT_IN_TREE ? DEFAULT_SCALE : tree!.rootScaleOf(node);
    }

    private pushCaret(textInput: UiTextInputHost, entity: Entity, x: number, y: number, width: number, height: number): void {
        const unchanged = entity === this._caretEntity && x === this._caretX && y === this._caretY && width === this._caretWidth && height === this._caretHeight;
        if (unchanged) return;
        this._caretEntity = entity;
        this._caretX = x;
        this._caretY = y;
        this._caretWidth = width;
        this._caretHeight = height;
        textInput.setActive({caretRect: {x, y, width, height}});
    }
}
