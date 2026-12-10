import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {Children, Parent} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {ShopMenuButton} from "./components";
import type {ShopMenuAction} from "./components";

const NO_CLICKS: readonly UiClickEvent[] = [];
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;
const NO_STEPS = 0;
const FIRST_CHILD_RANK = 0;
const NEXT_CHILD_RANK = 1;

function wrapped(index: number, count: number): number {
    return ((index % count) + count) % count;
}

export function enabledMenuActionOf(world: World, entity: Entity): ShopMenuAction | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity) || !entityManager.isEnabled(entity)) return undefined;
    const button = entityManager.getComponent<ShopMenuButton>(entity, ShopMenuButton);
    if (button === undefined) return undefined;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button.action;
}

export function clickedMenuAction(world: World): ShopMenuAction | undefined {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        const action = enabledMenuActionOf(world, clicks[i].target);
        if (action !== undefined) return action;
    }
    return undefined;
}

export function focusedMenuAction(world: World): ShopMenuAction | undefined {
    return enabledMenuActionOf(world, world.resources.getOrCreate(UiFocus).focused);
}

function enabledButtonsWithin(world: World, menuRoot: Entity, order: Entity[]): void {
    order.length = 0;
    const tree = world.resources.tryGet(UiTreeIndex);
    const menuNode = tree?.indexOf(menuRoot) ?? NOT_IN_TREE;
    if (tree === undefined || menuNode === NOT_IN_TREE) return;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (enabledMenuActionOf(world, tree.entities[node]) !== undefined) order.push(tree.entities[node]);
    }
}

export function moveMenuFocus(world: World, menuRoot: Entity, steps: number, order: Entity[]): void {
    enabledButtonsWithin(world, menuRoot, order);
    if (order.length === 0 || steps === NO_STEPS) return;
    const focus = world.resources.getOrCreate(UiFocus);
    const current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (steps > NO_STEPS ? FIRST_BUTTON : order.length - 1) : wrapped(current + steps, order.length);
    focus.focus(order[next]);
}

export function focusFirstMenuButton(world: World, menuRoot: Entity, order: Entity[]): boolean {
    enabledButtonsWithin(world, menuRoot, order);
    if (order.length === 0) return false;
    world.resources.getOrCreate(UiFocus).focus(order[FIRST_BUTTON]);
    return true;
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
