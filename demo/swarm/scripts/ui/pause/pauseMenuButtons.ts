import type {Entity, World} from "@jsengine/engine/core";
import {NOT_IN_TREE, UiFocus, UiTreeIndex} from "@jsengine/engine/ui";
import {SwarmPauseButton} from "./pauseComponents";
import type {SwarmPauseAction} from "./pauseComponents";
import {clickedMenuAction, enabledMenuActionOf} from "../menuButtons";
import {playUiNavigateSound} from "../../audio/cueSounds";

export const NEXT_BUTTON = 1;
export const PREVIOUS_BUTTON = -1;

const NOT_FOUND = -1;
const FIRST_BUTTON = 0;

export function enabledPauseActionOf(world: World, entity: Entity): SwarmPauseAction | undefined {
    return enabledMenuActionOf(world, entity, SwarmPauseButton);
}

export function clickedPauseAction(world: World): SwarmPauseAction | undefined {
    return clickedMenuAction(world, SwarmPauseButton);
}

export function moveMenuFocus(world: World, menuRoot: Entity, direction: number, order: Entity[], isEntry: (world: World, entity: Entity) => boolean): void {
    const tree = world.resources.tryGet(UiTreeIndex);
    const menuNode = tree?.indexOf(menuRoot) ?? NOT_IN_TREE;
    if (tree === undefined || menuNode === NOT_IN_TREE) return;
    order.length = 0;
    for (let node = menuNode; node < tree.subtreeEnd[menuNode]; node++) {
        if (isEntry(world, tree.entities[node])) order.push(tree.entities[node]);
    }
    if (order.length === 0) return;
    const focus = world.resources.getOrCreate(UiFocus);
    const current = order.indexOf(focus.focused);
    const next = current === NOT_FOUND ? (direction === NEXT_BUTTON ? FIRST_BUTTON : order.length - 1) : (current + direction + order.length) % order.length;
    focus.focus(order[next]);
    playUiNavigateSound(world);
}

function isPauseEntry(world: World, entity: Entity): boolean {
    return enabledPauseActionOf(world, entity) !== undefined;
}

export function movePauseFocus(world: World, menuRoot: Entity, direction: number, order: Entity[]): void {
    moveMenuFocus(world, menuRoot, direction, order, isPauseEntry);
}
