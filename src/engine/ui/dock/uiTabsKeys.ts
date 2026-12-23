import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import type {KeyDownEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {wrappedIndex} from "../../math/wrappedIndex";
import {KEYBOARD_FOCUS, UiFocus} from "../input/uiFocus";
import {acceptsUiInput} from "../input/uiInputTarget";
import type {UiKeyHandler} from "../input/uiKeyHandlers";
import {FIRST_ROW_INDEX} from "../list/uiRowIndex";
import {UiTabs} from "./uiTabs";
import {UI_TABS_PART_ROLES, UiTabsPart} from "./uiTabsPart";
import {selectUiTab, tabsHolding} from "./uiTabsSelecting";
import {UiTabsState} from "./uiTabsState";

const CONSUMED = true;
const NOT_CONSUMED = false;
const NEXT_TAB = 1;
const PREVIOUS_TAB = -1;
const NO_POSITION = 0;
const NO_TABS = 0;

function isPlain(event: KeyDownEvent): boolean {
    return !event.ctrl && !event.alt && !event.shift && !event.meta;
}

function isCtrlOnly(event: KeyDownEvent): boolean {
    return event.ctrl && !event.alt && !event.shift && !event.meta;
}

function pageStep(event: KeyDownEvent): number | undefined {
    if (!isCtrlOnly(event)) return undefined;
    if (event.key === Key.PageDown) return NEXT_TAB;
    return event.key === Key.PageUp ? PREVIOUS_TAB : undefined;
}

function stripStep(key: Key): number | undefined {
    if (key === Key.Right) return NEXT_TAB;
    return key === Key.Left ? PREVIOUS_TAB : undefined;
}

export class UiTabsKeys implements UiKeyHandler {
    public constructor(private readonly _world: World) {
    }

    public ownerOf(focused: Entity): Entity {
        return tabsHolding(this._world, focused);
    }

    public keyDown(event: KeyDownEvent, focused: Entity): boolean {
        const tabs = this.ownerOf(focused);
        if (tabs === NULL_ENTITY || !acceptsUiInput(this._world.entityManager, tabs)) return NOT_CONSUMED;
        const count = this._world.entityManager.getComponent<UiTabs>(tabs, UiTabs)!.titles.length;
        if (count === NO_TABS) return NOT_CONSUMED;
        const paged = pageStep(event);
        if (paged !== undefined) return this.step(tabs, focused, paged, count);
        if (!isPlain(event) || !this.isStrip(focused)) return NOT_CONSUMED;
        const stepped = stripStep(event.key);
        if (stepped !== undefined) return this.step(tabs, focused, stepped, count);
        if (event.key === Key.Home) return this.select(tabs, focused, FIRST_ROW_INDEX);
        return event.key === Key.End ? this.select(tabs, focused, count - 1) : NOT_CONSUMED;
    }

    private isStrip(focused: Entity): boolean {
        return this._world.entityManager.getComponent<UiTabsPart>(focused, UiTabsPart)?.role === UI_TABS_PART_ROLES.strip;
    }

    private step(tabs: Entity, focused: Entity, step: number, count: number): boolean {
        const active = this._world.entityManager.getComponent<UiTabs>(tabs, UiTabs)!.active;
        return this.select(tabs, focused, wrappedIndex(active + step, count));
    }

    private select(tabs: Entity, focused: Entity, index: number): boolean {
        if (selectUiTab(this._world, tabs, index, focused, NO_POSITION, NO_POSITION) && !this.isStrip(focused)) this.focusStrip(tabs);
        return CONSUMED;
    }

    private focusStrip(tabs: Entity): void {
        const strip = this._world.entityManager.getComponent<UiTabsState>(tabs, UiTabsState)!.strip;
        if (strip !== NULL_ENTITY) this._world.resources.getOrCreate(UiFocus).focus(strip, KEYBOARD_FOCUS);
    }
}
