import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {TanksMenuButton} from "./menuComponents";
import type {TanksMenuAction} from "./menuComponents";
import {isDisabled, isHovered} from "./menuInput";

export const NEXT_BUTTON = 1;
export const PREVIOUS_BUTTON = -1;

const NO_CLICKS: readonly UiClickEvent[] = [];
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;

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

export function menuButtonsOf(world: World, menuRoot: Entity, buttons: Entity[]): Entity[] {
    buttons.length = 0;
    const tree = world.resources.tryGet(UiTreeIndex), menuNode = menuNodeOf(world, menuRoot);
    if (tree === undefined || menuNode === NOT_IN_TREE) return buttons;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (world.entityManager.hasComponent(tree.entities[node], TanksMenuButton)) buttons.push(tree.entities[node]);
    }
    return buttons;
}

function enabledButtonsOf(world: World, menuRoot: Entity, buttons: Entity[]): Entity[] {
    menuButtonsOf(world, menuRoot, buttons);
    let enabled = 0;
    for (const button of buttons) {
        if (enabledMenuActionOf(world, button) !== undefined) buttons[enabled++] = button;
    }
    buttons.length = enabled;
    return buttons;
}

function enabledButtonWithin(world: World, tree: UiTreeIndex, ancestorNode: number): Entity {
    for (let node = ancestorNode; node < tree.subtreeEnd[ancestorNode]; node++) {
        if (enabledMenuActionOf(world, tree.entities[node]) !== undefined) return tree.entities[node];
    }
    return NULL_ENTITY;
}

export function hoveredMenuButton(world: World, menuRoot: Entity): Entity {
    const tree = world.resources.tryGet(UiTreeIndex), menuNode = menuNodeOf(world, menuRoot);
    if (tree === undefined || menuNode === NOT_IN_TREE) return NULL_ENTITY;
    for (let node = menuNode + 1; node < tree.subtreeEnd[menuNode]; node++) {
        const entity = tree.entities[node];
        if (!world.entityManager.hasComponent(entity, UiInteractable) || !isHovered(world, entity) || isDisabled(world, entity)) continue;
        return enabledMenuActionOf(world, entity) !== undefined ? entity : enabledButtonWithin(world, tree, tree.parentIndex[node]);
    }
    return NULL_ENTITY;
}

export function movesMenuFocus(world: World, menuRoot: Entity, direction: number, buttons: Entity[]): boolean {
    const order = enabledButtonsOf(world, menuRoot, buttons);
    if (order.length === 0) return false;
    const focus = world.resources.getOrCreate(UiFocus), current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (direction === NEXT_BUTTON ? FIRST_BUTTON : order.length - 1) : (current + direction + order.length) % order.length;
    const moves = order[next] !== focus.focused;
    focus.focus(order[next]);
    return moves;
}

export function focusMenuAction(world: World, menuRoot: Entity, action: TanksMenuAction, buttons: Entity[]): boolean {
    for (const button of enabledButtonsOf(world, menuRoot, buttons)) {
        if (enabledMenuActionOf(world, button) !== action) continue;
        world.resources.getOrCreate(UiFocus).focus(button);
        return true;
    }
    return false;
}
