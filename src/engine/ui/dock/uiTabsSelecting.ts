import {NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {parentEntityOf} from "../../scene/sceneHierarchy";
import {UiEvents} from "../input/uiEvents";
import {isRowIndex} from "../list/uiRowIndex";
import {UiTabs} from "./uiTabs";
import {UiTabsPart} from "./uiTabsPart";

export function wrappedTabIndex(index: number, step: number, count: number): number {
    return ((index + step) % count + count) % count;
}

export function tabsHolding(world: World, entity: Entity): Entity {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return NULL_ENTITY;
    const part = entityManager.getComponent<UiTabsPart>(entity, UiTabsPart);
    if (part !== undefined && entityManager.exists(part.tabs)) return part.tabs;
    for (let node: Entity | undefined = entity; node !== undefined; node = parentEntityOf(world, node)) {
        if (entityManager.hasComponent(node, UiTabs)) return node;
    }
    return NULL_ENTITY;
}

export function selectUiTab(world: World, tabs: Entity, index: number, origin: Entity, x: number, y: number): boolean {
    const component = world.entityManager.getComponent<UiTabs>(tabs, UiTabs);
    if (component === undefined || !isRowIndex(index, component.titles.length) || component.active === index) return false;
    component.active = index;
    world.resources.getOrCreate(UiEvents).emit("change", tabs, origin, x, y);
    return true;
}

export function requestUiTabClose(world: World, tabs: Entity, index: number, origin: Entity, x: number, y: number): void {
    const component = world.entityManager.getComponent<UiTabs>(tabs, UiTabs);
    if (component === undefined || !component.closable || !isRowIndex(index, component.titles.length)) return;
    world.resources.getOrCreate(UiEvents).emit("close", tabs, origin, x, y).index = index;
}
