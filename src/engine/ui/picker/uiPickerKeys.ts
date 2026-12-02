import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {EMITS_CANCEL} from "../popup/uiHierarchyClose";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiListSelection} from "../list/uiListSelection";
import {UiListState} from "../list/uiListState";
import {visiblePickerRows} from "./uiPickerItems";
import {UiPickerList} from "./uiPickerList";
import {chooseUiPickerItem, closeUiPicker} from "./uiPickerPopup";
import {highlightPickerRow} from "./uiPickerRows";
import {UiPickerState} from "./uiPickerState";
import {pickerOfSearch} from "./uiPickerTarget";
import {pickerThemeOf} from "./uiPickerTheme";
import {popupContaining} from "../popup/uiPopupScope";
import {navigatedRow} from "../list/uiRowNavigation";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NO_POSITION = 0;

function movesHighlight(key: Key): boolean {
    return key === Key.Up || key === Key.Down || key === Key.PageUp || key === Key.PageDown;
}

export class UiPickerKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return popupContaining(this._world, focused);
    }

    public reportsChangesOf(field: Entity): boolean {
        return pickerOfSearch(this._world, field) !== NULL_ENTITY;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.alt || event.shift || event.meta) return NOT_CONSUMED;
        const picker = pickerOfSearch(this._world, focused);
        if (picker === NULL_ENTITY) return NOT_CONSUMED;
        const list = this._world.entityManager.getComponent<UiPickerState>(picker, UiPickerState)!.list;
        if (event.key === Key.Escape) closeUiPicker(this._world, picker, EMITS_CANCEL);
        else if (event.key === Key.Enter) this.chooseHighlighted(picker, list, focused);
        else if (movesHighlight(event.key)) this.moveHighlight(list, event.key);
        else return NOT_CONSUMED;
        return CONSUMED;
    }

    private chooseHighlighted(picker: Entity, list: Entity, focused: Entity): void {
        const entityManager = this._world.entityManager;
        const cursor = entityManager.getComponent<UiListSelection>(list, UiListSelection)?.cursor;
        const item = cursor === undefined ? undefined : entityManager.getComponent<UiPickerList>(list, UiPickerList)?.filtered[cursor];
        if (item !== undefined) chooseUiPickerItem(this._world, picker, item, focused, NO_POSITION, NO_POSITION);
    }

    private moveHighlight(list: Entity, key: Key): void {
        const entityManager = this._world.entityManager;
        const selection = entityManager.getComponent<UiListSelection>(list, UiListSelection);
        const count = entityManager.getComponent<UiPickerList>(list, UiPickerList)?.filtered.length;
        if (selection === undefined || count === undefined) return;
        const target = navigatedRow(key, selection.cursor, count, visiblePickerRows(pickerThemeOf(this._world), count));
        if (target === undefined || target === selection.cursor) return;
        highlightPickerRow(selection, target);
        const state = entityManager.getComponent<UiListState>(list, UiListState);
        if (state !== undefined) state.revealRow = target;
    }
}
