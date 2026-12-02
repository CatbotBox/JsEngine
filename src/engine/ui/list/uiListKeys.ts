import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PLAIN_CLICK} from "../selection/listSelection";
import type {SelectionModifiers} from "../selection/listSelection";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiList} from "./uiList";
import {listColumnsOf} from "./uiListColumns";
import {UiListLabels} from "./uiListLabels";
import {listRowCountOf, listRowHeightOf, pageRowsOf} from "./uiListRows";
import {activateListRow, clickListRow, moveListCursor, selectAllListRows, selectionModifiersFrom} from "./uiListSelecting";
import {UiListSelection} from "./uiListSelection";
import {UiListState} from "./uiListState";
import {listViewportHeightOf} from "./uiListViewport";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";
import {navigatedCell} from "./uiCellNavigation";
import {extendedPrefix, isBlankText, typeAheadLive, typeAheadMatchAmong} from "./uiTypeAhead";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;
const NO_ROWS = 0;

function isPlain(modifiers: SelectionModifiers): boolean {
    return !modifiers.toggle && !modifiers.extend;
}

function togglesOnly(modifiers: SelectionModifiers): boolean {
    return modifiers.toggle && !modifiers.extend;
}

export class UiListKeys implements UiKeyHandler {
    private _clockMs = 0;

    public constructor(private readonly _world: World) {
    }

    public advanceClock(deltaMs: number): void {
        this._clockMs += deltaMs;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.alt || !this.acceptsKeys(focused)) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        const list = entityManager.getComponent<UiList>(focused, UiList)!;
        const selection = entityManager.getComponent<UiListSelection>(focused, UiListSelection)!;
        const modifiers = selectionModifiersFrom(event);
        const count = listRowCountOf(list);
        switch (event.key) {
            case Key.A:
                return togglesOnly(modifiers) && selectAllListRows(this._world, focused, focused);
            case Key.Enter:
                if (!isPlain(modifiers)) return NOT_CONSUMED;
                activateListRow(this._world, focused, selection.cursor, focused, NO_POSITION, NO_POSITION);
                return CONSUMED;
            case Key.Space:
                return this.space(focused, selection, modifiers, count);
        }
        const pageRows = pageRowsOf(listViewportHeightOf(entityManager, focused), listRowHeightOf(list));
        const columns = listColumnsOf(entityManager.getComponent<UiListState>(focused, UiListState));
        const target = navigatedCell(event.key, selection.cursor, count, pageRows, columns);
        if (target === undefined) return NOT_CONSUMED;
        if (togglesOnly(modifiers)) moveListCursor(this._world, focused, target);
        else clickListRow(this._world, focused, target, modifiers, focused, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    public typed(text: string, focused: Entity): boolean {
        if (!this.acceptsKeys(focused)) return NOT_CONSUMED;
        const entityManager = this._world.entityManager;
        const count = listRowCountOf(entityManager.getComponent<UiList>(focused, UiList)!);
        const provider = this._world.resources.tryGet(UiListLabels)?.providerFor(focused);
        if (provider === undefined || count === NO_ROWS) return NOT_CONSUMED;
        const state = entityManager.getComponent<UiListState>(focused, UiListState)!;
        const now = this._clockMs;
        if (isBlankText(text) && !typeAheadLive(state.typedPrefix, state.typedAtMs, now)) return NOT_CONSUMED;
        state.typedPrefix = extendedPrefix(state.typedPrefix, state.typedAtMs, now, text);
        state.typedAtMs = now;
        const cursor = entityManager.getComponent<UiListSelection>(focused, UiListSelection)!.cursor;
        const match = typeAheadMatchAmong(count, index => provider.labelOf(focused, index), state.typedPrefix, cursor);
        if (match !== NO_ROW_INDEX) clickListRow(this._world, focused, match, PLAIN_CLICK, focused, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    private space(list: Entity, selection: Readonly<UiListSelection>, modifiers: SelectionModifiers, count: number): boolean {
        const state = this._world.entityManager.getComponent<UiListState>(list, UiListState)!;
        if (isPlain(modifiers) && typeAheadLive(state.typedPrefix, state.typedAtMs, this._clockMs)) return CONSUMED;
        if (isRowIndex(selection.cursor, count)) clickListRow(this._world, list, selection.cursor, modifiers, list, NO_POSITION, NO_POSITION);
        return CONSUMED;
    }

    private acceptsKeys(focused: Entity): boolean {
        const entityManager = this._world.entityManager;
        if (focused === NULL_ENTITY || !entityManager.exists(focused) || !entityManager.hasComponent(focused, UiList)) return false;
        return acceptsUiInput(entityManager, focused) && entityManager.hasComponent(focused, UiListSelection) && entityManager.hasComponent(focused, UiListState);
    }
}
