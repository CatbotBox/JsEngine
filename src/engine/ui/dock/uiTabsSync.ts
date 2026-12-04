import {commandBufferOf, NULL_ENTITY} from "../../core";
import type {Entity, EntityCommandBuffer, World} from "../../core";
import {UiBox} from "../node/uiBox";
import {UiLayout} from "../node/uiLayout";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import type {UiTabsView} from "./uiTabs";
import {destroyUiTabsParts, styleTabsStrip, styleTabsTitle, tabsStripComponents, tabsStripName, tabsTitleComponents, tabsTitleName} from "./uiTabsParts";
import type {TabsTitleLook} from "./uiTabsParts";
import {NO_TAB_TITLES, UiTabsState} from "./uiTabsState";
import type {UiTabsTheme} from "./uiTabsTheme";
import {uiTextMetricsOf} from "../node/uiLayoutHooks";
import {UiText} from "../node/uiText";

const COLUMN_DIRECTION = "column";
const NO_GAP = 0;

function restyleTitles(world: World, state: Readonly<UiTabsState>, look: TabsTitleLook, labels: readonly string[]): void {
    const entityManager = world.entityManager;
    for (let index = 0; index < state.titles.length; index++) {
        const title = state.titles[index];
        styleTabsTitle(look, index, labels[index], entityManager.getComponent<UiText>(title, UiText)!, entityManager.getComponent<UiLayout>(title, UiLayout)!,
            entityManager.getComponent<UiBox>(title, UiBox)!);
    }
}

function rebuildTitles(world: World, entity: Entity, state: UiTabsState, look: TabsTitleLook, labels: readonly string[], buffer: EntityCommandBuffer): void {
    const entityManager = world.entityManager;
    for (const title of state.titles) {
        if (entityManager.exists(title)) buffer.destroyEntity(title);
    }
    const name = tabsTitleName(entityManager, entity);
    state.titles = labels.map((label, index) => buffer.createEntity(name, tabsTitleComponents(look, entity, state.strip, index, label)));
    state.dragKind = look.dragKind;
    state.revealed = NO_ROW_INDEX;
}

export function syncUiTabsParts(world: World, entity: Entity, tabs: UiTabsView, theme: Readonly<UiTabsTheme>,
    buffer: EntityCommandBuffer = commandBufferOf(world)): void {
    const entityManager = world.entityManager;
    const layout = entityManager.getComponent<UiLayout>(entity, UiLayout)!;
    layout.direction = COLUMN_DIRECTION;
    layout.gap = NO_GAP;
    const state = entityManager.getComponent<UiTabsState>(entity, UiTabsState)!;
    const look: TabsTitleLook = {active: tabs.active, closable: tabs.closable, dragKind: tabs.dragKind, theme, metrics: uiTextMetricsOf(world)};
    if (state.strip === NULL_ENTITY || !entityManager.exists(state.strip)) {
        destroyUiTabsParts(entityManager, buffer, state);
        state.strip = buffer.createEntity(tabsStripName(entityManager, entity), tabsStripComponents(entity, theme));
        state.titles = NO_TAB_TITLES;
    } else {
        styleTabsStrip(theme, entityManager.getComponent<UiLayout>(state.strip, UiLayout)!, entityManager.getComponent<UiBox>(state.strip, UiBox)!);
    }
    const labels = tabs.titles;
    const reusable = labels.length === state.titles.length && state.dragKind === tabs.dragKind && state.titles.every(title => entityManager.exists(title));
    if (reusable) restyleTitles(world, state, look, labels);
    else rebuildTitles(world, entity, state, look, labels, buffer);
}
