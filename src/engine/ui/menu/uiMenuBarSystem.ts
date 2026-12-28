import {commandBufferOf, EntityCommandBufferSystem, NULL_ENTITY, System, Unchanged} from "../../core";
import type {Component, Entity} from "../../core";
import {Input} from "../../input/input";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {NotSaved} from "../../scene/notSaved";
import {Parent} from "../../translation/parent";
import {UiBox} from "../node/uiBox";
import {UiEvents} from "../input/uiEvents";
import {UiFocus} from "../input/uiFocus";
import {UiFocusable} from "../input/uiFocusable";
import {WITHOUT_CANCEL} from "../popup/uiHierarchyClose";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {UiMenu} from "./uiMenu";
import {UiMenuBar} from "./uiMenuBar";
import {closeMenuBarMenu, forgetMenuBarMenu, leaveMenuBar, menuBarHolding, openMenuBarMenu, toggleMenuBarFocus} from "./uiMenuBarMenus";
import {UiMenuBarState} from "./uiMenuBarState";
import {UiMenuBarTitle} from "./uiMenuBarTitle";
import {HIGHLIGHTS_NONE, syncMenuTitleSpacing} from "./uiMenuPopup";
import {menuThemeOf} from "./uiMenuTheme";
import {rebuildMenuRows} from "./uiMenuRebuild";
import type {UiMenuTheme} from "./uiMenuTheme";
import {UiPopup} from "../popup/uiPopup";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiText} from "../node/uiText";
import {UiMenuSystem} from "./uiMenuSystem";
import type {SystemCtor} from "../../core/system";

const NOT_IN_TAB_ORDER = -1;
const UNNAMED_BAR = "menuBar";
const TITLE_NAME_SUFFIX = ".title";
const STATE_COMPONENTS = {read: {bar: UiMenuBar}, write: {state: UiMenuBarState}};
const EVERY_BAR = {includeEntity: true as const};

function titleComponents(bar: Entity, index: number, label: string, theme: Readonly<UiMenuTheme>): Component[] {
    const title = new UiMenuBarTitle();
    title.bar = bar;
    title.index = index;
    const text = new UiText();
    text.text = label;
    text.foreground = theme.titleForeground;
    const box = new UiBox();
    box.hoveredBackground = theme.titleHoveredBackground;
    const layout = new UiLayout();
    syncMenuTitleSpacing(layout, theme);
    const focusable = new UiFocusable();
    focusable.tabIndex = NOT_IN_TAB_ORDER;
    focusable.focusOnClick = false;
    return [title, text, box, layout, new UiInteractable(), focusable, new Parent(bar), new NotSaved()];
}

function sameLabels(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((label, index) => label === b[index]);
}

export class UiMenuBarSystem extends System {
    private readonly _bars = this.createEntityQuery([UiMenuBar, UiMenuBarState]);
    private readonly _changedBars = {includeEntity: true as const, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _withOpenMenus: Entity[] = [];
    private _altArmed = false;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiMenuSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._bars);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(Input);
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiFocus);
    }

    override onDisable(): void {
        this._altArmed = false;
    }

    onUpdate() {
        this.settleBars();
        this.syncTitles();
        const events = this.world.resources.getOrCreate(UiEvents).events;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type === "click" && event.button === PointerButton.Left) this.clickTitle(event.target);
            else if (event.type === "pointerEnter") this.hoverTitle(event.target);
        }
        this.watchAltTaps();
    }

    private settleBars(): void {
        const entityManager = this.entityManager;
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        const holder = menuBarHolding(this.world, focused);
        this._bars.stream(STATE_COMPONENTS, EVERY_BAR).consume(({entity, state}) => {
            let changed = false;
            const holdsFocus = holder === entity || focused === state.menu || state.menuRows.includes(focused);
            if (!holdsFocus && state.returnFocus !== focused) {
                state.returnFocus = focused;
                changed = true;
            }
            if (state.menu === NULL_ENTITY) return changed ? undefined : Unchanged;
            const menuExists = entityManager.exists(state.menu);
            if (state.menuPending) {
                if (!menuExists) return changed ? undefined : Unchanged;
                state.menuPending = false;
                return undefined;
            }
            if (menuExists && entityManager.getComponent<UiPopup>(state.menu, UiPopup)?.closing !== true) {
                this._withOpenMenus.push(entity);
                return changed ? undefined : Unchanged;
            }
            forgetMenuBarMenu(state);
            return undefined;
        });
        const withOpenMenus = this._withOpenMenus;
        for (let i = 0; i < withOpenMenus.length; i++) this.followOpenMenuItems(withOpenMenus[i]);
        withOpenMenus.length = 0;
    }

    private followOpenMenuItems(entity: Entity): void {
        const entityManager = this.entityManager;
        const state = entityManager.getComponent<UiMenuBarState>(entity, UiMenuBarState)!;
        const items = entityManager.getComponent<UiMenuBar>(entity, UiMenuBar)!.menus[state.open]?.items;
        if (items === undefined || items.length === 0) {
            closeMenuBarMenu(this.world, entity, WITHOUT_CANCEL);
            return;
        }
        const menu = entityManager.getComponent<UiMenu>(state.menu, UiMenu);
        if (menu === undefined || menu.items === items) return;
        menu.items = items;
        rebuildMenuRows(this.world, state.menu);
    }

    private syncTitles(): void {
        this._changedBars.filterLastUpdated = this.lastUpdateStamp;
        this._bars.stream({read: {bar: UiMenuBar}}, this._changedBars).consume(({entity, bar}) => this.syncTitlesOf(entity, bar));
    }

    private syncTitlesOf(entity: Entity, bar: Readonly<UiMenuBar>): void {
        const entityManager = this.entityManager;
        const state = entityManager.getComponent<UiMenuBarState>(entity, UiMenuBarState)!;
        const labels = bar.menus.map(menu => menu.label);
        if (sameLabels(labels, state.labels)) return;
        const titles = state.titles;
        state.labels = labels;
        if (labels.length === titles.length && titles.every(title => entityManager.exists(title))) {
            for (let i = 0; i < titles.length; i++) {
                const text = entityManager.getComponent<UiText>(titles[i], UiText);
                if (text !== undefined && text.text !== labels[i]) text.text = labels[i];
            }
            return;
        }
        closeMenuBarMenu(this.world, entity, WITHOUT_CANCEL);
        const buffer = commandBufferOf(this.world);
        for (let i = 0; i < titles.length; i++) buffer.destroyEntity(titles[i]);
        const theme = menuThemeOf(this.world);
        const name = (entityManager.nameOf(entity) ?? UNNAMED_BAR) + TITLE_NAME_SUFFIX;
        state.titles = labels.map((label, index) => buffer.createEntity(name, titleComponents(entity, index, label, theme)));
    }

    private titleAt(target: Entity): Readonly<UiMenuBarTitle> | undefined {
        const entityManager = this.entityManager;
        if (!entityManager.exists(target)) return undefined;
        const title = entityManager.getComponent<UiMenuBarTitle>(target, UiMenuBarTitle);
        return title === undefined || !acceptsUiInput(entityManager, title.bar) ? undefined : title;
    }

    private clickTitle(target: Entity): void {
        const title = this.titleAt(target);
        if (title === undefined) return;
        const state = this.entityManager.getComponent<UiMenuBarState>(title.bar, UiMenuBarState)!;
        if (state.open === title.index) leaveMenuBar(this.world, title.bar);
        else openMenuBarMenu(this.world, title.bar, title.index, HIGHLIGHTS_NONE);
    }

    private hoverTitle(target: Entity): void {
        const title = this.titleAt(target);
        if (title === undefined) return;
        const state = this.entityManager.getComponent<UiMenuBarState>(title.bar, UiMenuBarState)!;
        if (state.open !== NO_ROW_INDEX && state.open !== title.index) openMenuBarMenu(this.world, title.bar, title.index, HIGHLIGHTS_NONE);
    }

    private watchAltTaps(): void {
        const events = this.world.resources.getOrCreate(Input).events;
        for (let i = 0; i < events.length; i++) {
            const event = events[i];
            if (event.type === "keyDown") {
                if (event.key !== Key.Alt) this._altArmed = false;
                else if (!event.repeat) this._altArmed = !event.ctrl && !event.shift && !event.meta;
            } else if (event.type === "pointerDown" || event.type === "wheel") {
                this._altArmed = false;
            } else if (event.type === "keyUp" && event.key === Key.Alt && this._altArmed) {
                this._altArmed = false;
                toggleMenuBarFocus(this.world, this.world.resources.getOrCreate(UiFocus).focused);
            }
        }
    }
}
