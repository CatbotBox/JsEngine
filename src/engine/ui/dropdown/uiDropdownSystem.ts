import {EntityCommandBufferSystem, NULL_ENTITY, System} from "../../core";
import type {Entity} from "../../core";
import {Input} from "../../input/input";
import {PointerButton} from "../../input/pointerButton";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiDropdown} from "./uiDropdown";
import {UiDropdownDrawer} from "./uiDropdownDrawer";
import {UiDropdownKeys} from "./uiDropdownKeys";
import {
    chooseDropdownOption,
    closeDropdownPopup,
    forgetDropdownPopup,
    highlightDropdownOption,
    openDropdownPopup,
    revealHighlightedOption,
} from "./uiDropdownPopup";
import {UiDropdownState} from "./uiDropdownState";
import {dropdownOf, listOwnerOf, optionTargetOf, UiDropdownOptionTarget} from "./uiDropdownTarget";
import {UiEvents} from "../input/uiEvents";
import type {UiClickEvent} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {EMITS_CANCEL, WITHOUT_CANCEL} from "../popup/uiPopupClose";
import {isWithinEntity} from "../popup/uiPopupScope";
import {isTabTraversal} from "../input/uiTabOrder";
import {UiPopupDismissSystem} from "../popup/uiPopupDismissSystem";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiDropdownLookSystem} from "./uiDropdownLookSystem";
import type {SystemCtor} from "../../core/system";

export class UiDropdownSystem extends System {
    private readonly _dropdowns = this.createEntityQuery([UiDropdown, UiDropdownState]);
    private readonly _drawer = new UiDropdownDrawer(this);
    private readonly _option = new UiDropdownOptionTarget();
    private readonly _opened: Entity[] = [];
    private readonly _closing: Entity[] = [];
    private readonly _lost: Entity[] = [];
    private _keys!: UiDropdownKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem, UiPopupDismissSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._dropdowns);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        resources.getOrCreate(UiContentDrawers).add(this._drawer);
        this._keys = new UiDropdownKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiContentDrawers)?.remove(this._drawer);
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        this._keys.advanceClock(this.world.time.deltaTimeMs);
        const events = this.world.resources.getOrCreate(UiEvents);
        const all = events.events;
        const count = all.length;
        for (let i = 0; i < count; i++) {
            const event = all[i];
            if (event.type === "click" && event.button === PointerButton.Left) this.click(event);
            else if (event.type === "pointerEnter") this.hover(event.target);
            else if (event.type === "cancel") this.forgetDismissed(event.target);
        }
        this.closeOnTab();
        this.settleOpenLists();
    }

    private click(click: UiClickEvent): void {
        const target = click.target;
        const entityManager = this.entityManager;
        if (entityManager.exists(target) && entityManager.hasComponent(target, UiDropdown)) {
            this.toggle(target);
            return;
        }
        const option = optionTargetOf(this.world, target, this._option);
        if (option.dropdown === NULL_ENTITY || !acceptsUiInput(entityManager, option.dropdown)) return;
        const dropdown = option.dropdown, index = option.index;
        closeDropdownPopup(this.world, dropdown, WITHOUT_CANCEL);
        chooseDropdownOption(this.world, dropdown, index, click.origin, click.x, click.y);
    }

    private toggle(entity: Entity): void {
        if (!acceptsUiInput(this.entityManager, entity)) return;
        if (this.stateOf(entity).popup === NULL_ENTITY) openDropdownPopup(this.world, entity);
        else closeDropdownPopup(this.world, entity, EMITS_CANCEL);
    }

    private hover(row: Entity): void {
        const option = optionTargetOf(this.world, row, this._option);
        if (option.dropdown !== NULL_ENTITY) highlightDropdownOption(this.world, option.dropdown, option.index);
    }

    private forgetDismissed(popup: Entity): void {
        const owner = listOwnerOf(this.world, popup);
        if (owner !== NULL_ENTITY) forgetDropdownPopup(this.stateOf(owner));
    }

    private closeOnTab(): void {
        const keys = this.world.resources.getOrCreate(Input).events;
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i];
            if (key.type !== "keyDown" || !isTabTraversal(key)) continue;
            const focused = this.world.resources.getOrCreate(UiFocus).focused;
            const owner = dropdownOf(this.world, focused);
            if (owner !== NULL_ENTITY && owner !== focused) closeDropdownPopup(this.world, owner, EMITS_CANCEL);
        }
    }

    private settleOpenLists(): void {
        const opened = this._opened, closing = this._closing, lost = this._lost;
        opened.length = 0;
        closing.length = 0;
        lost.length = 0;
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        const entityManager = this.entityManager;
        this._dropdowns.stream({read: {state: UiDropdownState}}, {includeEntity: true}).consume(({entity, state}) => {
            const popup = state.popup;
            if (popup === NULL_ENTITY) return;
            if (!entityManager.exists(popup)) {
                if (!state.opening) lost.push(entity);
                return;
            }
            if (state.opening) {
                opened.push(entity);
                return;
            }
            const focusStayed = focused === entity || isWithinEntity(this.world, focused, popup);
            if (!focusStayed || !acceptsUiInput(entityManager, entity)) closing.push(entity);
        });
        for (let i = 0; i < lost.length; i++) forgetDropdownPopup(this.stateOf(lost[i]));
        for (let i = 0; i < opened.length; i++) this.finishOpening(opened[i]);
        for (let i = 0; i < closing.length; i++) closeDropdownPopup(this.world, closing[i], EMITS_CANCEL);
    }

    private finishOpening(entity: Entity): void {
        const state = this.stateOf(entity);
        const focus = this.world.resources.getOrCreate(UiFocus);
        state.opening = false;
        focus.focus(state.popup, focus.focusVisible);
        revealHighlightedOption(this.world, entity);
    }

    private stateOf(entity: Entity): UiDropdownState {
        return this.entityManager.getComponent<UiDropdownState>(entity, UiDropdownState)!;
    }
}

export const UI_DROPDOWN_SYSTEMS: readonly SystemCtor<System>[] = [UiDropdownSystem, UiDropdownLookSystem];
