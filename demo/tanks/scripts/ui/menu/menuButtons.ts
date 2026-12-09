import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {Children, Parent} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {TanksMenuButton} from "./menuComponents";
import type {TanksMenuAction} from "./menuComponents";

export const NEXT_BUTTON = 1;
export const PREVIOUS_BUTTON = -1;

const NO_CLICKS: readonly UiClickEvent[] = [];
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;
const FIRST_CHILD_RANK = 0;
const NEXT_CHILD_RANK = 1;

export function enabledMenuActionOf(world: World, entity: Entity): TanksMenuAction | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
    const button = entityManager.getComponent<TanksMenuButton>(entity, TanksMenuButton);
    if (button === undefined) return undefined;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button.action;
}

function menuNodeOf(world: World, menuRoot: Entity): number {
    return world.resources.tryGet(UiTreeIndex)?.indexOf(menuRoot) ?? NOT_IN_TREE;
}

function isInMenu(tree: UiTreeIndex, menuNode: number, entity: Entity): boolean {
    const node = tree.indexOf(entity);
    return node !== NOT_IN_TREE && node >= menuNode && node < tree.subtreeEnd[menuNode];
}

export function clickedMenuAction(world: World, menuRoot: Entity): TanksMenuAction | undefined {
    const tree = world.resources.tryGet(UiTreeIndex), menuNode = menuNodeOf(world, menuRoot);
    if (tree === undefined || menuNode === NOT_IN_TREE) return undefined;
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left || !isInMenu(tree, menuNode, clicks[i].target)) continue;
        const action = enabledMenuActionOf(world, clicks[i].target);
        if (action !== undefined) return action;
    }
    return undefined;
}

export function focusedMenuAction(world: World, menuRoot: Entity): TanksMenuAction | undefined {
    const tree = world.resources.tryGet(UiTreeIndex), menuNode = menuNodeOf(world, menuRoot), focused = world.resources.getOrCreate(UiFocus).focused;
    if (tree === undefined || menuNode === NOT_IN_TREE || !isInMenu(tree, menuNode, focused)) return undefined;
    return enabledMenuActionOf(world, focused);
}

function enabledButtonsOf(world: World, menuRoot: Entity, buttons: Entity[]): Entity[] {
    buttons.length = 0;
    const tree = world.resources.tryGet(UiTreeIndex), menuNode = menuNodeOf(world, menuRoot);
    if (tree === undefined || menuNode === NOT_IN_TREE) return buttons;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (enabledMenuActionOf(world, tree.entities[node]) !== undefined) buttons.push(tree.entities[node]);
    }
    return buttons;
}

export function moveMenuFocus(world: World, menuRoot: Entity, direction: number, buttons: Entity[]): void {
    const order = enabledButtonsOf(world, menuRoot, buttons);
    if (order.length === 0) return;
    const focus = world.resources.getOrCreate(UiFocus), current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (direction === NEXT_BUTTON ? FIRST_BUTTON : order.length - 1) : (current + direction + order.length) % order.length;
    focus.focus(order[next]);
}

export function focusMenuAction(world: World, menuRoot: Entity, action: TanksMenuAction, buttons: Entity[]): boolean {
    for (const button of enabledButtonsOf(world, menuRoot, buttons)) {
        if (enabledMenuActionOf(world, button) !== action) continue;
        world.resources.getOrCreate(UiFocus).focus(button);
        return true;
    }
    return false;
}

export function orderMenuChildren(world: World, menuEntities: readonly Entity[]): boolean {
    const entityManager = world.entityManager, ranks = new Map<Entity, number>();
    for (const entity of menuEntities) {
        if (!entityManager.exists(entity)) return false;
        const parent = entityManager.getComponent<Parent>(entity, Parent)?.entity;
        if (parent === undefined) continue;
        const children = entityManager.getComponent<Children>(parent, Children);
        if (children === undefined) return false;
        const rank = ranks.get(parent) ?? FIRST_CHILD_RANK;
        if (children.indexOf(entity) !== rank) children.insertChild(entity, rank);
        ranks.set(parent, rank + NEXT_CHILD_RANK);
    }
    return true;
}
