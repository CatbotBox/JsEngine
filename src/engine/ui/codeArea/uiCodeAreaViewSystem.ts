import {NULL_ENTITY, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {NO_SCROLLBAR_UNITS, SCROLLBAR_THICKNESS_UNITS} from "../layout/scrollbarGeometry";
import {UiContentBox} from "../node/uiContentBox";
import {measuredContentOf} from "../node/uiEntityContent";
import {UiHost} from "../node/uiHost";
import type {UiScreenRect} from "../node/uiHost";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextField} from "../textField/uiTextField";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiTextFieldState} from "../textField/uiTextFieldState";
import {matchingBrackets} from "./codeBrackets";
import {CodeEditing} from "./codeEditing";
import {searchMatches} from "./codeSearch";
import {UiCodeArea} from "./uiCodeArea";
import {gutterColumns, MESSAGE_GAP_COLUMNS} from "./uiCodeAreaDraw";
import {UiCodeAreaState} from "./uiCodeAreaState";

const DEFAULT_SCALE = 1;
const CARET_ROWS = 1;
const CARET_MARGIN_COLUMNS = 2;
const PARTLY_SHOWN_LINES = 2;

function trackOf(length: number): number {
    return length > NO_SCROLLBAR_UNITS ? SCROLLBAR_THICKNESS_UNITS : NO_SCROLLBAR_UNITS;
}

function revealedOffset(offset: number, at: number, margin: number, view: number): number {
    const nearest = Math.min(Math.max(offset, at + 1 + margin - view), at);
    return Math.abs(nearest - offset) > view / 2 ? Math.floor(at - view / 2) : nearest;
}

function isSameRect(a: UiScreenRect, b: UiScreenRect | undefined): boolean {
    return b !== undefined && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export class UiCodeAreaViewSystem extends System {
    private readonly _areas = this.createEntityQuery([UiCodeArea, UiTextField, UiTextFieldState, UiCodeAreaState, UiSize]);
    private readonly _content = new UiContentBox();
    private readonly _view = new UiContentBox();
    private _caretEntity: Entity = NULL_ENTITY;
    private _sentCaret: UiScreenRect | undefined;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    onUpdate() {
        const focused = this.world.resources.tryGet(UiFocus)?.focused ?? NULL_ENTITY, entities: Entity[] = [];
        this._areas.stream({}, {includeEntity: true}).forEach(({entity}) => void entities.push(entity));
        let holdsCaret = false;
        for (const entity of entities) {
            this.follow(entity);
            if (entity !== focused) continue;
            holdsCaret = true;
            this.pushCaret(entity);
        }
        if (!holdsCaret) this.releaseCaret(focused);
    }

    private follow(entity: Entity): void {
        const {entityManager} = this, area = entityManager.getComponent<UiCodeArea>(entity, UiCodeArea)!, state = entityManager.getComponent<UiCodeAreaState>(entity, UiCodeAreaState)!;
        const {editing} = entityManager.getComponent<UiTextFieldState>(entity, UiTextFieldState)!;
        if (!(editing instanceof CodeEditing)) return;
        const {layout} = state, {caret} = editing;
        layout.follow(editing.text, editing.codePoints, area.language);
        const textChanged = state.shownVersion !== layout.version, caretMoved = state.revealedCaret !== caret;
        if (textChanged || state.matchedSearch !== area.search) {
            state.matches = searchMatches(editing.text, area.search);
            state.matchedSearch = area.search;
        }
        if (textChanged || caretMoved) state.brackets = matchingBrackets(editing.codePoints, caret, layout, area.language !== undefined);
        if (textChanged) state.shownVersion = layout.version;
        this.fit(entity, area, state, caret, caretMoved);
    }

    private fit(entity: Entity, area: Readonly<UiCodeArea>, state: UiCodeAreaState, caret: number, caretMoved: boolean): void {
        const {entityManager} = this, {layout} = state, container = parentEntityOf(this.world, entity), scroll = container === undefined ? undefined : entityManager.getComponent<UiScroll>(container, UiScroll);
        if (container === undefined || scroll === undefined) return;
        const gutter = gutterColumns(layout.lineCount), view = measuredContentOf(entityManager, container, this._view);
        const columns = view.width - trackOf(scroll.verticalTrackLength), rows = view.height - trackOf(scroll.horizontalTrackLength);
        if (columns <= gutter || rows <= 0) return;
        const size = entityManager.getComponent<UiSize>(entity, UiSize)!, width = Math.max(columns, gutter + this.widestOf(area, layout) + CARET_MARGIN_COLUMNS), height = Math.max(rows, layout.lineCount);
        if (size.widthMode !== "fixed") size.widthMode = "fixed";
        if (size.heightMode !== "fixed") size.heightMode = "fixed";
        if (size.width !== width) size.width = width;
        if (size.height !== height) size.height = height;
        if (caretMoved) {
            const {line, column} = layout.placeOf(caret), top = revealedOffset(scroll.scrollY, line, 0, rows), left = revealedOffset(scroll.scrollX, column, CARET_MARGIN_COLUMNS, columns - gutter);
            const scrollY = Math.max(0, Math.min(top, height - rows)), scrollX = Math.max(0, Math.min(left, width - columns));
            if (scroll.scrollY !== scrollY) scroll.scrollY = scrollY;
            if (scroll.scrollX !== scrollX) scroll.scrollX = scrollX;
            state.revealedCaret = caret;
        }
        const firstShownLine = Math.max(0, Math.floor(scroll.scrollY)), shownLines = Math.ceil(rows) + PARTLY_SHOWN_LINES;
        if (state.firstShownLine !== firstShownLine) state.firstShownLine = firstShownLine;
        if (state.shownLines !== shownLines) state.shownLines = shownLines;
        if (state.shownLeft !== scroll.scrollX) state.shownLeft = scroll.scrollX;
        if (state.shownColumns !== columns - gutter) state.shownColumns = columns - gutter;
    }

    private widestOf(area: Readonly<UiCodeArea>, layout: UiCodeAreaState["layout"]): number {
        return area.marks.reduce((widest, {line, message}) => line >= layout.lineCount ? widest : Math.max(widest, layout.placeOf(layout.endOf(line)).column + MESSAGE_GAP_COLUMNS + message.length), layout.widestColumns);
    }

    private pushCaret(entity: Entity): void {
        const textInput = this.world.resources.tryGet(UiHost)?.textInput, {entityManager} = this, {editing} = entityManager.getComponent<UiTextFieldState>(entity, UiTextFieldState)!;
        if (textInput === undefined || !(editing instanceof CodeEditing)) return;
        const {layout} = entityManager.getComponent<UiCodeAreaState>(entity, UiCodeAreaState)!, content = measuredContentOf(entityManager, entity, this._content), {line, column} = layout.placeOf(editing.caret);
        const tree = this.world.resources.tryGet(UiTreeIndex), node = tree?.indexOf(entity) ?? NOT_IN_TREE, scale = node === NOT_IN_TREE ? DEFAULT_SCALE : tree!.scaleOf(node);
        const rect = {
            x: (content.left + gutterColumns(layout.lineCount) + column) * scale,
            y: (content.top + line) * scale,
            width: uiTextMetricsOf(this.world).caretUnits * scale,
            height: CARET_ROWS * scale,
        };
        if (entity === this._caretEntity && isSameRect(rect, this._sentCaret)) return;
        this._caretEntity = entity;
        this._sentCaret = rect;
        textInput.setActive({caretRect: rect});
    }

    private releaseCaret(focused: Entity): void {
        if (this._caretEntity === NULL_ENTITY) return;
        this._caretEntity = NULL_ENTITY;
        this._sentCaret = undefined;
        const takenByField = focused !== NULL_ENTITY && this.entityManager.exists(focused) && this.entityManager.hasComponent(focused, UiTextField);
        if (!takenByField) this.world.resources.tryGet(UiHost)?.textInput?.setActive(null);
    }
}
