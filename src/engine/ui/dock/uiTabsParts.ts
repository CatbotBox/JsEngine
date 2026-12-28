import {NULL_ENTITY} from "../../core";
import type {Component, Entity, EntityCommandBuffer, EntityManager} from "../../core";
import {TextColor} from "../../rendering/textColor";
import {NotSaved} from "../../scene/notSaved";
import {Parent} from "../../translation/parent";
import {lineWidthUnits} from "../text/textColumns";
import {COLUMN_METRICS} from "../text/textMetrics";
import type {UiTextMetrics} from "../text/textMetrics";
import {UiBox} from "../node/uiBox";
import {UiDraggable} from "../input/uiDraggable";
import {UiFocusable} from "../input/uiFocusable";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {NO_ROW_INDEX} from "../list/uiRowIndex";
import {UiScroll} from "../node/uiScroll";
import {UiSize} from "../node/uiSize";
import {UI_TABS_PART_ROLES, UiTabsPart} from "./uiTabsPart";
import type {UiTabsPartRole} from "./uiTabsPart";
import {NOT_DRAGGABLE} from "./uiTabsState";
import type {UiTabsState} from "./uiTabsState";
import type {UiTabsTheme} from "./uiTabsTheme";
import {UiText} from "../node/uiText";

export interface TabsTitleLook {
    readonly active: number;
    readonly closable: boolean;
    readonly dragKind: string;
    readonly theme: Readonly<UiTabsTheme>;
    readonly metrics: UiTextMetrics;
}

const NO_TRAILING_COLUMNS = 0;
const NOT_IN_TAB_ORDER = -1;
const FILL_WEIGHT = 1;
const UNNAMED_TABS = "tabs";
const STRIP_NAME_SUFFIX = ".strip";
const TITLE_NAME_SUFFIX = ".tab";

function tabsPart(tabs: Entity, index: number, role: UiTabsPartRole): UiTabsPart {
    const part = new UiTabsPart();
    part.tabs = tabs;
    part.index = index;
    part.role = role;
    return part;
}

export function tabsCloseColumns(look: TabsTitleLook): number {
    return look.closable ? look.theme.closeGap + lineWidthUnits(look.theme.closeGlyph, look.metrics) : NO_TRAILING_COLUMNS;
}

export function styleTabsStrip(theme: Readonly<UiTabsTheme>, layout: UiLayout, box: UiBox): void {
    layout.direction = "row";
    layout.gap = lineWidthUnits(theme.separatorGlyph, COLUMN_METRICS);
    layout.paddingLeft = theme.stripPaddingX;
    layout.paddingRight = theme.stripPaddingX;
    box.background = theme.stripBackground;
    box.focusedBackground = theme.focusedStripBackground;
    box.borderColor = theme.stripBorderColor;
}

export function styleTabsTitle(look: TabsTitleLook, index: number, label: string, text: UiText, layout: UiLayout, box: UiBox): void {
    const active = index === look.active;
    const theme = look.theme;
    text.text = label;
    text.foreground = active ? theme.activeForeground : theme.foreground;
    text.trailingColumns = tabsCloseColumns(look);
    layout.paddingLeft = theme.paddingX;
    layout.paddingRight = theme.paddingX;
    layout.paddingTop = theme.paddingY;
    layout.paddingBottom = theme.paddingY;
    box.background = active ? theme.activeBackground : TextColor.DEFAULT;
    box.hoveredBackground = active ? theme.activeBackground : theme.hoveredBackground;
}

export function tabsStripComponents(tabs: Entity, theme: Readonly<UiTabsTheme>): Component[] {
    const layout = new UiLayout(), box = new UiBox(), scroll = new UiScroll(), size = new UiSize();
    styleTabsStrip(theme, layout, box);
    scroll.horizontalScrollEnabled = true;
    scroll.verticalScrollEnabled = false;
    scroll.scrollbar = "never";
    size.widthMode = "fill";
    size.width = FILL_WEIGHT;
    const focusable = new UiFocusable();
    focusable.tabIndex = NOT_IN_TAB_ORDER;
    return [tabsPart(tabs, NO_ROW_INDEX, UI_TABS_PART_ROLES.strip), layout, box, scroll, size, focusable, new Parent(tabs), new NotSaved()];
}

export function tabsTitleComponents(look: TabsTitleLook, tabs: Entity, strip: Entity, index: number, label: string): Component[] {
    const text = new UiText(), layout = new UiLayout(), box = new UiBox(), interactable = new UiInteractable();
    styleTabsTitle(look, index, label, text, layout, box);
    const components: Component[] = [tabsPart(tabs, index, UI_TABS_PART_ROLES.title), text, layout, box, interactable, new Parent(strip)];
    if (look.dragKind === NOT_DRAGGABLE) return components;
    const draggable = new UiDraggable();
    draggable.kind = look.dragKind;
    interactable.drag = true;
    return [...components, draggable];
}

export function tabsStripName(entityManager: EntityManager, tabs: Entity): string {
    return (entityManager.nameOf(tabs) ?? UNNAMED_TABS) + STRIP_NAME_SUFFIX;
}

export function tabsTitleName(entityManager: EntityManager, tabs: Entity): string {
    return (entityManager.nameOf(tabs) ?? UNNAMED_TABS) + TITLE_NAME_SUFFIX;
}

export function destroyUiTabsParts(entityManager: EntityManager, buffer: EntityCommandBuffer, state: Readonly<UiTabsState>): void {
    for (const title of state.titles) {
        if (entityManager.exists(title)) buffer.destroyEntity(title);
    }
    if (state.strip !== NULL_ENTITY && entityManager.exists(state.strip)) buffer.destroyEntity(state.strip);
}
