import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {Children, Parent} from "@jsengine/engine/translation";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {SwarmPauseButton} from "./pauseComponents";
import type {SwarmPauseAction} from "./pauseComponents";
import {playUiNavigateSound} from "../../audio/cueSounds";

export const NEXT_BUTTON = 1;
export const PREVIOUS_BUTTON = -1;

const NO_CLICKS: readonly UiClickEvent[] = [];
const NOT_FOUND = -1;
const FIRST_BUTTON = 0;
const FIRST_CHILD_RANK = 0;
const NEXT_CHILD_RANK = 1;

export function enabledPauseActionOf(world: World, entity: Entity): SwarmPauseAction | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
    const button = entityManager.getComponent<SwarmPauseButton>(entity, SwarmPauseButton);
    if (button === undefined) return undefined;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button.action;
}

export function clickedPauseAction(world: World): SwarmPauseAction | undefined {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        const action = enabledPauseActionOf(world, clicks[i].target);
        if (action !== undefined) return action;
    }
    return undefined;
}

export function movePauseFocus(world: World, menuRoot: Entity, direction: number, order: Entity[]): void {
    const tree = world.resources.tryGet(UiTreeIndex);
    const menuNode = tree?.indexOf(menuRoot) ?? NOT_IN_TREE;
    if (tree === undefined || menuNode === NOT_IN_TREE) return;
    order.length = 0;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (enabledPauseActionOf(world, tree.entities[node]) !== undefined) order.push(tree.entities[node]);
    }
    if (order.length === 0) return;
    const focus = world.resources.getOrCreate(UiFocus);
    const current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (direction === NEXT_BUTTON ? FIRST_BUTTON : order.length - 1) : (current + direction + order.length) % order.length;
    focus.focus(order[next]);
    playUiNavigateSound(world);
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
