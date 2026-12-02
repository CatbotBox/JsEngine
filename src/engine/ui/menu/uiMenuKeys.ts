import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {KEYBOARD_FOCUS} from "../input/uiFocus";
import {EMITS_CANCEL} from "../popup/uiHierarchyClose";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {UiMenu} from "./uiMenu";
import {UiMenuBar} from "./uiMenuBar";
import {focusNeighbourTitle, leaveMenuBar, NEXT_MENU, openMenuBarMenu, PREVIOUS_MENU, switchMenuBarMenu, toggleMenuBarFocus} from "./uiMenuBarMenus";
import {UiMenuBarState} from "./uiMenuBarState";
import {UiMenuBarTitle} from "./uiMenuBarTitle";
import {firstMenuRow, lastMenuRow, menuLabelOf, nextMenuRow, opensSubmenu, previousMenuRow} from "./uiMenuItem";
import {activateMenuRow, closeUiMenu, FROM_KEYBOARD, highlightMenuRow, HIGHLIGHTS_FIRST, menuOfFocus, openSubmenu, TAKES_FOCUS} from "./uiMenuPopup";
import {UiMenuState} from "./uiMenuState";
import {UiPopup} from "../popup/uiPopup";
import {popupChainRootOf} from "../popup/uiPopupChain";
import {isRowIndex, NO_ROW_INDEX} from "../list/uiRowIndex";
import {extendedPrefix, isBlankText, typeAheadLive, typeAheadMatchAmong} from "../list/uiTypeAhead";

const CONSUMED = true;
const NOT_CONSUMED = false;

function togglesMenuBar(event: KeyDownEvent): boolean {
    return event.key === Key.F10 && !event.shift && !event.alt;
}

function activates(key: Key): boolean {
    return key === Key.Enter || key === Key.Space;
}

export class UiMenuKeys implements UiKeyHandler {
    private _clockMs = 0;

    public constructor(private readonly _world: World) {
    }

    public advanceClock(deltaMs: number): void {
        this._clockMs += deltaMs;
    }

    public ownerOf(focused: Entity): Entity {
        const menu = this.menuEntityAt(focused);
        if (menu !== NULL_ENTITY) return menu;
        return this.titleAt(focused) === undefined ? NULL_ENTITY : focused;
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        if (event.ctrl || event.meta) return NOT_CONSUMED;
        if (togglesMenuBar(event)) return toggleMenuBarFocus(this._world, focused);
        if (event.alt || event.shift) return NOT_CONSUMED;
        const menu = this.menuEntityAt(focused);
        if (menu !== NULL_ENTITY) return this.menuKey(event, menu, this._world.entityManager.getComponent<UiMenu>(menu, UiMenu)!);
        const title = this.titleAt(focused);
        return title === undefined ? NOT_CONSUMED : this.titleKey(event, title);
    }

    public typed(text: string, focused: Entity): boolean {
        const entity = this.menuEntityAt(focused);
        if (entity === NULL_ENTITY) return NOT_CONSUMED;
        const state = this.stateOf(entity);
        const now = this._clockMs;
        if (isBlankText(text) && !typeAheadLive(state.typedPrefix, state.typedAtMs, now)) return NOT_CONSUMED;
        state.typedPrefix = extendedPrefix(state.typedPrefix, state.typedAtMs, now, text);
        state.typedAtMs = now;
        const items = this._world.entityManager.getComponent<UiMenu>(entity, UiMenu)!.items;
        const match = typeAheadMatchAmong(items.length, index => menuLabelOf(items, index), state.typedPrefix, state.highlighted);
        if (match !== NO_ROW_INDEX) highlightMenuRow(this._world, entity, match, KEYBOARD_FOCUS);
        return CONSUMED;
    }

    private menuEntityAt(focused: Entity): Entity {
        const entityManager = this._world.entityManager;
        if (focused === NULL_ENTITY || !acceptsUiInput(entityManager, focused)) return NULL_ENTITY;
        const menu = menuOfFocus(this._world, focused);
        const popup = menu === NULL_ENTITY ? undefined : entityManager.getComponent<UiPopup>(menu, UiPopup);
        return popup !== undefined && !popup.closing ? menu : NULL_ENTITY;
    }

    private titleAt(focused: Entity): Readonly<UiMenuBarTitle> | undefined {
        const entityManager = this._world.entityManager;
        if (focused === NULL_ENTITY || !acceptsUiInput(entityManager, focused)) return undefined;
        return entityManager.getComponent<UiMenuBarTitle>(focused, UiMenuBarTitle);
    }

    private stateOf(menu: Entity): UiMenuState {
        return this._world.entityManager.getComponent<UiMenuState>(menu, UiMenuState)!;
    }

    private menuKey(event: KeyDownEvent, entity: Entity, menu: Readonly<UiMenu>): boolean {
        const state = this.stateOf(entity);
        const items = menu.items;
        if (event.key === Key.Space && typeAheadLive(state.typedPrefix, state.typedAtMs, this._clockMs)) return CONSUMED;
        if (activates(event.key)) {
            activateMenuRow(this._world, entity, state.highlighted, FROM_KEYBOARD);
            return CONSUMED;
        }
        switch (event.key) {
            case Key.Down:
                highlightMenuRow(this._world, entity, nextMenuRow(items, state.highlighted), KEYBOARD_FOCUS);
                return CONSUMED;
            case Key.Up:
                highlightMenuRow(this._world, entity, previousMenuRow(items, state.highlighted), KEYBOARD_FOCUS);
                return CONSUMED;
            case Key.Home:
                highlightMenuRow(this._world, entity, firstMenuRow(items), KEYBOARD_FOCUS);
                return CONSUMED;
            case Key.End:
                highlightMenuRow(this._world, entity, lastMenuRow(items), KEYBOARD_FOCUS);
                return CONSUMED;
            case Key.Right:
                this.right(entity, menu, state.highlighted);
                return CONSUMED;
            case Key.Left:
                this.left(entity);
                return CONSUMED;
            case Key.Escape:
                closeUiMenu(this._world, entity, EMITS_CANCEL);
                return CONSUMED;
            default:
                return NOT_CONSUMED;
        }
    }

    private right(entity: Entity, menu: Readonly<UiMenu>, highlighted: number): void {
        if (isRowIndex(highlighted, menu.items.length) && opensSubmenu(menu.items[highlighted])) {
            openSubmenu(this._world, entity, highlighted, HIGHLIGHTS_FIRST, TAKES_FOCUS);
            return;
        }
        const bar = this.barOwning(entity);
        if (bar !== NULL_ENTITY) switchMenuBarMenu(this._world, bar, NEXT_MENU, HIGHLIGHTS_FIRST);
    }

    private left(entity: Entity): void {
        const entityManager = this._world.entityManager;
        const parent = entityManager.getComponent<UiPopup>(entity, UiPopup)?.parentPopup ?? NULL_ENTITY;
        if (parent !== NULL_ENTITY && entityManager.getComponent<UiMenu>(parent, UiMenu) !== undefined) {
            closeUiMenu(this._world, entity, EMITS_CANCEL);
            return;
        }
        const bar = this.barOwning(entity);
        if (bar !== NULL_ENTITY) switchMenuBarMenu(this._world, bar, PREVIOUS_MENU, HIGHLIGHTS_FIRST);
    }

    private barOwning(menu: Entity): Entity {
        const entityManager = this._world.entityManager;
        const owner = entityManager.getComponent<UiMenu>(popupChainRootOf(this._world, menu), UiMenu)?.owner ?? NULL_ENTITY;
        return entityManager.getComponent<UiMenuBar>(owner, UiMenuBar) === undefined ? NULL_ENTITY : owner;
    }

    private titleKey(event: KeyDownEvent, title: Readonly<UiMenuBarTitle>): boolean {
        const state = this._world.entityManager.getComponent<UiMenuBarState>(title.bar, UiMenuBarState);
        if (state === undefined) return NOT_CONSUMED;
        const menuOpen = state.open !== NO_ROW_INDEX;
        switch (event.key) {
            case Key.Left:
            case Key.Right: {
                const step = event.key === Key.Right ? NEXT_MENU : PREVIOUS_MENU;
                if (menuOpen) switchMenuBarMenu(this._world, title.bar, step, HIGHLIGHTS_FIRST);
                else focusNeighbourTitle(this._world, title, step);
                return CONSUMED;
            }
            case Key.Down:
            case Key.Enter:
            case Key.Space:
                openMenuBarMenu(this._world, title.bar, title.index, HIGHLIGHTS_FIRST);
                return CONSUMED;
            case Key.Escape:
                leaveMenuBar(this._world, title.bar);
                return CONSUMED;
            default:
                return NOT_CONSUMED;
        }
    }
}
