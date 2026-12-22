import type {Entity, World} from "@jsengine/engine/core";
import {clickedMenuAction, enabledMenuActionOf} from "../menuButtons";
import {SwarmTitleButton} from "./titleComponents";
import type {SwarmTitleAction} from "./titleComponents";

export function enabledTitleActionOf(world: World, entity: Entity): SwarmTitleAction | undefined {
    return enabledMenuActionOf(world, entity, SwarmTitleButton);
}

export function isTitleEntry(world: World, entity: Entity): boolean {
    return enabledTitleActionOf(world, entity) !== undefined;
}

export function clickedTitleAction(world: World): SwarmTitleAction | undefined {
    return clickedMenuAction(world, SwarmTitleButton);
}
