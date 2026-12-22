import {EntityCommandBufferSystem, NULL_ENTITY, System} from "../../core";
import type {Entity, SystemCtor} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {UiEvents} from "../input/uiEvents";
import type {UiClickEvent} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {EMITS_CANCEL} from "../popup/uiHierarchyClose";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiListRow} from "../list/uiListRow";
import {UiListSystem} from "../list/uiListSystem";
import {listRowUnder} from "../list/uiListRowUnder";
import {UiPicker} from "./uiPicker";
import {UiPickerFilter} from "./uiPickerFilter";
import {UiPickerKeys} from "./uiPickerKeys";
import {UiPickerList} from "./uiPickerList";
import {chooseUiPickerItem, closeUiPicker, forgetUiPicker, openUiPicker, refitUiPickerPopup} from "./uiPickerPopup";
import {UiPickerState} from "./uiPickerState";
import {pickerOfPopup} from "./uiPickerTarget";
import {UiPopupDismissSystem} from "../popup/uiPopupDismissSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import {UiPickerRowLookSystem} from "./uiPickerRowLookSystem";
import {UiPickerRowSystem} from "./uiPickerRowSystem";

const OPEN_PICKERS = {read: {state: UiPickerState}};
const WITH_ENTITY = {includeEntity: true as const};

export class UiPickerSystem extends System {
    private readonly _pickers = this.createEntityQuery([UiPicker, UiPickerState]);
    private readonly _metricsWatch = new UiTextMetricsWatch();
    private _keys!: UiPickerKeys;
    private _filter!: UiPickerFilter;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem, UiPopupDismissSystem, UiListSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._pickers);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        this._keys = new UiPickerKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
        this._filter = new UiPickerFilter(this.world);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        const events = this.world.resources.getOrCreate(UiEvents).events;
        const count = events.length;
        for (let i = 0; i < count; i++) {
            const event = events[i];
            if (event.type === "click" && event.button === PointerButton.Left) this.click(event);
            else if (event.type === "cancel") this.forgetDismissed(event.target);
        }
        this._filter.settle();
        if (this._metricsWatch.changed(uiTextMetricsOf(this.world))) this.refitOpenPopups();
    }

    private click(click: UiClickEvent): void {
        const target = click.target;
        const entityManager = this.entityManager;
        if (!acceptsUiInput(entityManager, target)) return;
        const state = entityManager.getComponent<UiPickerState>(target, UiPickerState);
        if (state !== undefined && entityManager.hasComponent(target, UiPicker)) {
            if (state.popup === NULL_ENTITY) openUiPicker(this.world, target);
            else closeUiPicker(this.world, target, EMITS_CANCEL);
            return;
        }
        const pickerList = entityManager.getComponent<UiPickerList>(target, UiPickerList);
        const row = pickerList === undefined ? NULL_ENTITY : listRowUnder(this.world, target, click.origin);
        if (pickerList === undefined || row === NULL_ENTITY) return;
        const item = pickerList.filtered[entityManager.getComponent<UiListRow>(row, UiListRow)!.index];
        if (item !== undefined) chooseUiPickerItem(this.world, pickerList.picker, item, click.origin, click.x, click.y);
    }

    private refitOpenPopups(): void {
        this._pickers.stream(OPEN_PICKERS, WITH_ENTITY).forEach(({entity, state}) => {
            if (state.popup !== NULL_ENTITY) refitUiPickerPopup(this.world, entity);
        });
    }

    private forgetDismissed(popup: Entity): void {
        const picker = pickerOfPopup(this.world, popup);
        if (picker !== NULL_ENTITY) forgetUiPicker(this.entityManager.getComponent<UiPickerState>(picker, UiPickerState)!);
    }
}

export const UI_PICKER_SYSTEMS: readonly SystemCtor<System>[] = [UiPickerSystem, UiPickerRowSystem, UiPickerRowLookSystem];
