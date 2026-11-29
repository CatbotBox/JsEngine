import {EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "../core";
import type {Entity} from "../core";
import {PointerButton} from "../input/pointerButton";
import {UiContentDrawers} from "./uiContentDrawers";
import {UiContextMenuKeys} from "./uiContextMenuKeys";
import {UiEvents} from "./uiEvents";
import {POINTER_FOCUS, UiFocus} from "./uiFocus";
import {EMITS_CANCEL, WITHOUT_CANCEL} from "./uiHierarchyClose";
import {UiInputSystemGroup} from "./uiInputSystemGroup";
import {UiKeyHandlers} from "./uiKeyHandlers";
import {UiMenu} from "./uiMenu";
import {isMenuSeparator, opensSubmenu} from "./uiMenuItem";
import {UiMenuKeys} from "./uiMenuKeys";
import {
    activateMenuRow,
    closeSubmenuOf,
    focusMenu,
    forgetSubmenu,
    FROM_POINTER,
    highlightMenuRow,
    HIGHLIGHTS_NONE,
    holdsMenuFocus,
    KEEPS_FOCUS,
    openSubmenu,
} from "./uiMenuPopup";
import {rebuildMenuRows} from "./uiMenuRebuild";
import {UiMenuRow} from "./uiMenuRow";
import {UiMenuRowDrawer} from "./uiMenuRowDrawer";
import {UiMenuState} from "./uiMenuState";
import {UiPopup} from "./uiPopup";
import {closeUiPopupChain, popupChainRootOf} from "./uiPopupChain";
import {isRowIndex, NO_ROW_INDEX} from "./uiRowIndex";
import {UI_MENU_PRIORITY} from "./uiSystemPriorities";

export const MENU_HOVER_OPEN_DELAY_MS = 300;

const NO_ELAPSED_MS = 0;
const MENU_COMPONENTS = {read: {menu: UiMenu, popup: UiPopup}, write: {state: UiMenuState}};
const EVERY_MENU = {includeEntity: true as const};

export class UiMenuSystem extends System {
    private readonly _menus = this.createEntityQuery([UiMenu, UiMenuState, UiPopup]);
    private readonly _drawer = new UiMenuRowDrawer(this);
    private readonly _opened: Entity[] = [];
    private readonly _orphaned: Entity[] = [];
    private readonly _changed: Entity[] = [];
    private _keys!: UiMenuKeys;
    private _contextKeys!: UiContextMenuKeys;
    private _hoverMenu: Entity = NULL_ENTITY;
    private _hoverRow = NO_ROW_INDEX;
    private _hoverMs = NO_ELAPSED_MS;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override priority(): number {
        return UI_MENU_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._menus);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
        resources.getOrCreate(UiContentDrawers).add(this._drawer);
        this._keys = new UiMenuKeys(this.world);
        this._contextKeys = new UiContextMenuKeys(this.world);
        const keyHandlers = resources.getOrCreate(UiKeyHandlers);
        keyHandlers.add(this._keys);
        keyHandlers.add(this._contextKeys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiContentDrawers)?.remove(this._drawer);
        const keyHandlers = resources.tryGet(UiKeyHandlers);
        keyHandlers?.remove(this._keys);
        keyHandlers?.remove(this._contextKeys);
    }

    override onDisable(): void {
        this.forgetHover();
    }

    onUpdate() {
        const deltaMs = this.world.time.deltaTimeMs;
        this._keys.advanceClock(deltaMs);
        const events = this.world.resources.getOrCreate(UiEvents).events;
        let hoverBegan = false;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type === "click" && event.button === PointerButton.Left) this.click(event.target);
            else if (event.type === "pointerEnter" && this.hover(event.target)) hoverBegan = true;
        }
        this.settleMenus();
        this.dwell(hoverBegan ? NO_ELAPSED_MS : deltaMs);
    }

    private openRowOf(target: Entity): Readonly<UiMenuRow> | undefined {
        const entityManager = this.entityManager;
        if (!entityManager.exists(target)) return undefined;
        const row = entityManager.getComponent<UiMenuRow>(target, UiMenuRow);
        const popup = row === undefined ? undefined : entityManager.getComponent<UiPopup>(row.menu, UiPopup);
        return popup === undefined || popup.closing ? undefined : row;
    }

    private click(target: Entity): void {
        const row = this.openRowOf(target);
        if (row !== undefined) activateMenuRow(this.world, row.menu, row.index, FROM_POINTER);
    }

    private hover(target: Entity): boolean {
        const row = this.openRowOf(target);
        const items = row === undefined ? undefined : this.entityManager.getComponent<UiMenu>(row.menu, UiMenu)?.items;
        if (row === undefined || items === undefined || !isRowIndex(row.index, items.length) || isMenuSeparator(items[row.index])) return false;
        const menu = row.menu;
        highlightMenuRow(this.world, menu, row.index, POINTER_FOCUS);
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        if (holdsMenuFocus(this.world, popupChainRootOf(this.world, menu), focused)) focusMenu(this.world, menu, POINTER_FOCUS);
        this._hoverMenu = menu;
        this._hoverRow = row.index;
        this._hoverMs = NO_ELAPSED_MS;
        return true;
    }

    private settleMenus(): void {
        const opened = this._opened, orphaned = this._orphaned, changed = this._changed;
        opened.length = 0;
        orphaned.length = 0;
        changed.length = 0;
        const entityManager = this.entityManager;
        this._menus.stream(MENU_COMPONENTS, EVERY_MENU).consume(({entity, menu, popup, state}) => {
            if (state.opening) opened.push(entity);
            if (menu.items !== state.builtItems && !popup.closing) changed.push(entity);
            const ownerLost = popup.parentPopup === NULL_ENTITY && menu.owner !== NULL_ENTITY && !entityManager.exists(menu.owner);
            if (ownerLost && !popup.closing) orphaned.push(entity);
            if (state.submenu === NULL_ENTITY) return Unchanged;
            const submenuExists = entityManager.exists(state.submenu);
            if (state.submenuPending) {
                if (!submenuExists) return Unchanged;
                state.submenuPending = false;
                return undefined;
            }
            if (submenuExists && entityManager.getComponent<UiPopup>(state.submenu, UiPopup)?.closing !== true) return Unchanged;
            forgetSubmenu(state);
            return undefined;
        });
        for (let i = 0; i < changed.length; i++) rebuildMenuRows(this.world, changed[i]);
        for (let i = 0; i < opened.length; i++) this.finishOpening(opened[i]);
        for (let i = 0; i < orphaned.length; i++) closeUiPopupChain(this.world, orphaned[i], EMITS_CANCEL);
    }

    private finishOpening(menu: Entity): void {
        const state = this.entityManager.getComponent<UiMenuState>(menu, UiMenuState)!;
        state.opening = false;
        if (state.takesFocus) focusMenu(this.world, menu, this.world.resources.getOrCreate(UiFocus).focusVisible);
    }

    private dwell(deltaMs: number): void {
        const menu = this._hoverMenu;
        if (menu === NULL_ENTITY) return;
        const popup = this.entityManager.exists(menu) ? this.entityManager.getComponent<UiPopup>(menu, UiPopup) : undefined;
        if (popup === undefined || popup.closing) {
            this.forgetHover();
            return;
        }
        this._hoverMs += deltaMs;
        if (this._hoverMs < MENU_HOVER_OPEN_DELAY_MS) return;
        const row = this._hoverRow;
        this.forgetHover();
        this.dwellOn(menu, row);
    }

    private dwellOn(menuEntity: Entity, index: number): void {
        const menu = this.entityManager.getComponent<UiMenu>(menuEntity, UiMenu);
        const state = this.entityManager.getComponent<UiMenuState>(menuEntity, UiMenuState);
        if (menu === undefined || state === undefined || !isRowIndex(index, menu.items.length)) return;
        if (!opensSubmenu(menu.items[index])) {
            closeSubmenuOf(this.world, menuEntity, WITHOUT_CANCEL);
            return;
        }
        if (state.submenu === NULL_ENTITY || state.submenuRow !== index) openSubmenu(this.world, menuEntity, index, HIGHLIGHTS_NONE, KEEPS_FOCUS);
    }

    private forgetHover(): void {
        this._hoverMenu = NULL_ENTITY;
        this._hoverRow = NO_ROW_INDEX;
        this._hoverMs = NO_ELAPSED_MS;
    }
}
