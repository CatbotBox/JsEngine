import {EntityQuery, NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiFocus} from "../input/uiFocus";
import {EMITS_CANCEL} from "../popup/uiHierarchyClose";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiList} from "../list/uiList";
import {UiListSelection} from "../list/uiListSelection";
import {UiPicker} from "./uiPicker";
import {filteredPickerItems} from "./uiPickerItems";
import {UiPickerList} from "./uiPickerList";
import {closeUiPicker, forgetUiPicker} from "./uiPickerPopup";
import {showPickerRows} from "./uiPickerRows";
import {UiPickerState} from "./uiPickerState";
import {pickerThemeOf} from "./uiPickerTheme";
import {isWithinEntity} from "../popup/uiPopupScope";
import {UiSize} from "../node/uiSize";
import {UiTextField} from "../textField/uiTextField";

const PICKER_COMPONENTS = {read: {picker: UiPicker, state: UiPickerState}};
const WITH_ENTITY = {includeEntity: true as const};

export class UiPickerFilter {
    private readonly _lost: Entity[] = [];
    private readonly _opened: Entity[] = [];
    private readonly _closing: Entity[] = [];
    private readonly _refiltered: Entity[] = [];
    private readonly _pickers: EntityQuery<[typeof UiPicker, typeof UiPickerState]>;

    public constructor(private readonly _world: World) {
        this._pickers = new EntityQuery(_world, [UiPicker, UiPickerState]);
    }

    public settle(): void {
        const lost = this._lost, opened = this._opened, closing = this._closing, refiltered = this._refiltered;
        const entityManager = this._world.entityManager;
        const focused = this._world.resources.getOrCreate(UiFocus).focused;
        this._pickers.stream(PICKER_COMPONENTS, WITH_ENTITY).consume(({entity, picker, state}) => {
            const popup = state.popup;
            if (popup === NULL_ENTITY) return;
            if (!entityManager.exists(popup)) {
                if (!state.opening) lost.push(entity);
            } else if (state.opening) {
                opened.push(entity);
            } else if ((focused !== entity && !isWithinEntity(this._world, focused, popup)) || !acceptsUiInput(entityManager, entity)) {
                closing.push(entity);
            } else if (picker.items !== state.filteredItems || this.queryOf(state) !== state.query) {
                refiltered.push(entity);
            }
        });
        for (let i = 0; i < lost.length; i++) forgetUiPicker(this.stateOf(lost[i]));
        for (let i = 0; i < opened.length; i++) this.finishOpening(opened[i]);
        for (let i = 0; i < closing.length; i++) closeUiPicker(this._world, closing[i], EMITS_CANCEL);
        for (let i = 0; i < refiltered.length; i++) this.refilter(refiltered[i]);
        lost.length = opened.length = closing.length = refiltered.length = 0;
    }

    private finishOpening(entity: Entity): void {
        const state = this.stateOf(entity);
        const focus = this._world.resources.getOrCreate(UiFocus);
        state.opening = false;
        focus.focus(state.search, focus.focusVisible);
    }

    private refilter(entity: Entity): void {
        const entityManager = this._world.entityManager;
        const state = this.stateOf(entity);
        const picker = entityManager.getComponent<UiPicker>(entity, UiPicker)!;
        const theme = pickerThemeOf(this._world);
        state.query = this.queryOf(state);
        state.filteredItems = picker.items;
        const list = entityManager.getComponent<UiList>(state.list, UiList), size = entityManager.getComponent<UiSize>(state.list, UiSize);
        const selection = entityManager.getComponent<UiListSelection>(state.list, UiListSelection), pickerList = entityManager.getComponent<UiPickerList>(state.list, UiPickerList);
        if (list === undefined || size === undefined || selection === undefined || pickerList === undefined) return;
        const filtered = filteredPickerItems(picker.items, state.query, theme);
        showPickerRows({list, size, selection, pickerList, highlightedItem: picker.highlighted}, filtered, theme, {list: state.list, empty: state.empty}, entityManager);
    }

    private queryOf(state: Readonly<UiPickerState>): string {
        return this._world.entityManager.getComponent<UiTextField>(state.search, UiTextField)?.text ?? state.query;
    }

    private stateOf(entity: Entity): UiPickerState {
        return this._world.entityManager.getComponent<UiPickerState>(entity, UiPickerState)!;
    }
}
