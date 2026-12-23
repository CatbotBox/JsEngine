import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {wrappedIndex} from "@jsengine/engine/math";
import {NOT_IN_TREE, UiEvents, UiFocus, UiFocusable, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {ShopMenuButton} from "./components";
import type {ShopMenuAction} from "./components";
import {playShopSound} from "./shopSounds";
import {ShopConfig} from "../generated/config";

export type ButtonTest = (world: World, entity: Entity) => boolean;

const NO_CLICKS: readonly UiClickEvent[] = [];
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;
const NO_STEPS = 0;
const SKIPPED_BY_FOCUS = -1;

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

function isEnabledMenuButton(world: World, entity: Entity): boolean {
    return enabledMenuActionOf(world, entity) !== undefined && world.entityManager.getComponent<UiFocusable>(entity, UiFocusable)?.tabIndex !== SKIPPED_BY_FOCUS;
}

function buttonsWithin(world: World, menuRoot: Entity, order: Entity[], isButton: ButtonTest): void {
    order.length = 0;
    const tree = world.resources.tryGet(UiTreeIndex);
    const menuNode = tree?.indexOf(menuRoot) ?? NOT_IN_TREE;
    if (tree === undefined || menuNode === NOT_IN_TREE) return;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (isButton(world, tree.entities[node])) order.push(tree.entities[node]);
    }
}

export function moveMenuFocus(world: World, menuRoot: Entity, steps: number, order: Entity[]): void {
    moveFocusAmong(world, menuRoot, steps, order, isEnabledMenuButton);
}

export function moveFocusAmong(world: World, menuRoot: Entity, steps: number, order: Entity[], isButton: ButtonTest): void {
    buttonsWithin(world, menuRoot, order, isButton);
    if (order.length === 0 || steps === NO_STEPS) return;
    const focus = world.resources.getOrCreate(UiFocus);
    const current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (steps > NO_STEPS ? FIRST_BUTTON : order.length - 1) : wrappedIndex(current + steps, order.length);
    focus.focus(order[next]);
    playShopSound(world, world.resources.get(ShopConfig).sounds.menuMove);
}

export function focusFirstMenuButton(world: World, menuRoot: Entity, order: Entity[]): boolean {
    buttonsWithin(world, menuRoot, order, isEnabledMenuButton);
    if (order.length === 0) return false;
    world.resources.getOrCreate(UiFocus).focus(order[FIRST_BUTTON]);
    return true;
}
