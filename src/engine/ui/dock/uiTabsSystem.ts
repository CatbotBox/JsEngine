import {EntityCommandBufferSystem, System, Unchanged} from "../../core";
import type {Entity} from "../../core";
import {PointerButton} from "../../input/pointerButton";
import {lineWidthUnits} from "../text/textColumns";
import {UiTextMetricsWatch} from "../text/textMetricsWatch";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiContentDrawers} from "../node/uiContentDrawers";
import {UiEvents} from "../input/uiEvents";
import type {UiClickEvent} from "../input/uiEvents";
import {UiInputSystemGroup} from "../input/uiInputSystemGroup";
import {acceptsUiInput} from "../input/uiInputTarget";
import {UiKeyHandlers} from "../input/uiKeyHandlers";
import {UiLayout} from "../node/uiLayout";
import {UiRect} from "../node/uiRect";
import {isRowIndex} from "../list/uiRowIndex";
import {scrollIntoView} from "../node/uiScrollIntoView";
import {UiTabs} from "./uiTabs";
import {UiTabsDrawer} from "./uiTabsDrawer";
import {UiTabsKeys} from "./uiTabsKeys";
import {UI_TABS_PART_ROLES, UiTabsPart} from "./uiTabsPart";
import {requestUiTabClose, selectUiTab} from "./uiTabsSelecting";
import {UiTabsState} from "./uiTabsState";
import {syncUiTabsParts} from "./uiTabsSync";
import {builtInUiTabsTheme, tabsThemeOf} from "./uiTabsTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";
import {UiTextFieldHostSystem} from "../textField/uiTextFieldHostSystem";
import {UiTabsPageSystem} from "./uiTabsPageSystem";
import type {SystemCtor} from "../../core/system";

const TABS_COMPONENTS = {read: {tabs: UiTabs}};
const REVEAL_COMPONENTS = {read: {tabs: UiTabs}, write: {state: UiTabsState}};
const EVERY_TABS = {includeEntity: true as const};

export class UiTabsSystem extends System {
    private readonly _tabs = this.createEntityQuery([UiTabs, UiTabsState]);
    private readonly _changedTabs = {includeEntity: true as const, filterLastUpdated: 0, structuralFilter: "additions" as const};
    private readonly _themeWatch = new UiThemeWatch(builtInUiTabsTheme());
    private readonly _metricsWatch = new UiTextMetricsWatch();
    private readonly _drawer = new UiTabsDrawer(this);
    private _keys!: UiTabsKeys;

    override systemGroup() {
        return UiInputSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [UiTextFieldHostSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._tabs);
        this.world.ensureSystemExists(EntityCommandBufferSystem);
        const resources = this.world.resources;
        resources.getOrCreate(UiEvents);
        resources.getOrCreate(UiContentDrawers).add(this._drawer);
        this._keys = new UiTabsKeys(this.world);
        resources.getOrCreate(UiKeyHandlers).add(this._keys);
    }

    protected override onDestroy(): void {
        const resources = this.world.resources;
        resources.tryGet(UiContentDrawers)?.remove(this._drawer);
        resources.tryGet(UiKeyHandlers)?.remove(this._keys);
    }

    onUpdate() {
        const events = this.world.resources.getOrCreate(UiEvents).events;
        const count = events.length;
        for (let i = 0; i < count; i++) {
            const event = events[i];
            if (event.type === "click") this.click(event);
        }
        this.syncTabs();
        this.revealActiveTitles();
    }

    private syncTabs(): void {
        const theme = tabsThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const metricsChanged = this._metricsWatch.changed(uiTextMetricsOf(this.world));
        this._changedTabs.filterLastUpdated = this.lastUpdateStamp;
        this._tabs.stream(TABS_COMPONENTS, themeChanged || metricsChanged ? EVERY_TABS : this._changedTabs).consume(({entity, tabs}) => syncUiTabsParts(this.world, entity, tabs, theme));
    }

    private click(event: UiClickEvent): void {
        const entityManager = this.entityManager;
        const target = event.target;
        if (!entityManager.exists(target)) return;
        const part = entityManager.getComponent<UiTabsPart>(target, UiTabsPart);
        if (part === undefined || part.role !== UI_TABS_PART_ROLES.title || !acceptsUiInput(entityManager, part.tabs)) return;
        const tabs = entityManager.getComponent<UiTabs>(part.tabs, UiTabs);
        if (tabs === undefined || !isRowIndex(part.index, tabs.titles.length)) return;
        if (event.button === PointerButton.Middle) {
            requestUiTabClose(this.world, part.tabs, part.index, event.origin, event.x, event.y);
            return;
        }
        if (event.button !== PointerButton.Left) return;
        if (tabs.closable && this.onCloseGlyph(target, event.x)) requestUiTabClose(this.world, part.tabs, part.index, event.origin, event.x, event.y);
        else selectUiTab(this.world, part.tabs, part.index, event.origin, event.x, event.y);
    }

    private onCloseGlyph(title: Entity, x: number): boolean {
        const entityManager = this.entityManager;
        const rect = entityManager.getComponent<UiRect>(title, UiRect);
        const layout = entityManager.getComponent<UiLayout>(title, UiLayout);
        if (rect === undefined || layout === undefined) return false;
        const closeLeft = rect.x + rect.width - layout.paddingRight - lineWidthUnits(tabsThemeOf(this.world).closeGlyph, uiTextMetricsOf(this.world));
        return x >= closeLeft;
    }

    private revealActiveTitles(): void {
        const tree = this.world.resources.tryGet(UiTreeIndex);
        if (tree === undefined) return;
        this._tabs.stream(REVEAL_COMPONENTS, EVERY_TABS).consume(({tabs, state}) => {
            if (state.revealed === tabs.active || !isRowIndex(tabs.active, state.titles.length)) return Unchanged;
            const title = state.titles[tabs.active];
            if (tree.indexOf(title) === NOT_IN_TREE) return Unchanged;
            scrollIntoView(this.world, title);
            state.revealed = tabs.active;
            return undefined;
        });
    }
}

export const UI_TABS_SYSTEMS: readonly SystemCtor<System>[] = [UiTabsSystem, UiTabsPageSystem];
