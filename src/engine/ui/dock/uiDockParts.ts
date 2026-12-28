import type {Component, Entity, EntityManager} from "../../core";
import {NotSaved} from "../../scene/notSaved";
import {Children} from "../../translation/children";
import {Parent} from "../../translation/parent";
import type {DockSplit, DockStack} from "./dockLayout";
import {UiBox} from "../node/uiBox";
import {UI_DOCK_PART_ROLES, UiDockPart} from "./uiDockPart";
import type {UiDockPartRole} from "./uiDockPart";
import type {UiDockTheme} from "./uiDockTheme";
import {UI_HIT_TEST_MODES, UiHitTest} from "../input/uiHitTest";
import {UiLayout} from "../node/uiLayout";
import {UiOffset} from "../node/uiOffset";
import {UiSize} from "../node/uiSize";
import {UiSplit} from "./uiSplit";
import {UiTabs} from "./uiTabs";

const FILL_WEIGHT = 1;
const NO_EXTENT = 0;
const UNNAMED_DOCK = "dock";
const PREVIEW_ID = "preview";
const NAME_SEPARATOR = ".";

function dockPart(dock: Entity, id: string, role: UiDockPartRole): UiDockPart {
    const part = new UiDockPart();
    part.dock = dock;
    part.id = id;
    part.role = role;
    return part;
}

export function filledUiSize(): UiSize {
    const size = new UiSize();
    size.widthMode = "fill";
    size.heightMode = "fill";
    size.width = FILL_WEIGHT;
    size.height = FILL_WEIGHT;
    return size;
}

export function fillsBothAxes(size: Readonly<UiSize>): boolean {
    return size.widthMode === "fill" && size.heightMode === "fill";
}

export function dockPartName(entityManager: EntityManager, dock: Entity, id: string): string {
    return (entityManager.nameOf(dock) ?? UNNAMED_DOCK) + NAME_SEPARATOR + id;
}

export function dockSplitComponents(dock: Entity, split: DockSplit, parent: Entity, minimums: number[]): Component[] {
    const component = new UiSplit();
    component.axis = split.axis;
    component.sizes = [...split.sizes];
    component.minimums = minimums;
    return [dockPart(dock, split.id, UI_DOCK_PART_ROLES.split), component, filledUiSize(), new Children(), new Parent(parent)];
}

export function dockStackComponents(dock: Entity, stack: DockStack, parent: Entity, titles: string[], dragKind: string): Component[] {
    const tabs = new UiTabs();
    tabs.titles = titles;
    tabs.active = stack.panels.indexOf(stack.active);
    tabs.closable = true;
    tabs.dragKind = dragKind;
    return [dockPart(dock, stack.id, UI_DOCK_PART_ROLES.stack), tabs, filledUiSize(), new Children(), new Parent(parent)];
}

export function dockPageComponents(dock: Entity, panel: string, parent: Entity): Component[] {
    return [dockPart(dock, panel, UI_DOCK_PART_ROLES.page), new UiLayout(), filledUiSize(), new Children(), new Parent(parent)];
}

export function styleDockPreview(theme: Readonly<UiDockTheme>, box: UiBox): void {
    box.border = theme.previewBorder;
    box.borderColor = theme.previewColor;
    box.background = theme.previewBackground;
}

export function dockPreviewComponents(dock: Entity, theme: Readonly<UiDockTheme>): Component[] {
    const box = new UiBox(), size = new UiSize(), hitTest = new UiHitTest();
    styleDockPreview(theme, box);
    size.widthMode = "fixed";
    size.heightMode = "fixed";
    size.width = NO_EXTENT;
    size.height = NO_EXTENT;
    hitTest.mode = UI_HIT_TEST_MODES.never;
    return [dockPart(dock, PREVIEW_ID, UI_DOCK_PART_ROLES.preview), new UiOffset(), size, box, hitTest, new Parent(dock), new NotSaved()];
}

export function dockPreviewName(entityManager: EntityManager, dock: Entity): string {
    return dockPartName(entityManager, dock, PREVIEW_ID);
}
