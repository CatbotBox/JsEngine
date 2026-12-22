import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {UiEvents, UiInteractable} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";
import {SwarmTitleButton} from "./titleComponents";
import type {SwarmTitleAction} from "./titleComponents";

const NO_CLICKS: readonly UiClickEvent[] = [];

export function enabledTitleActionOf(world: World, entity: Entity): SwarmTitleAction | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
    const button = entityManager.getComponent<SwarmTitleButton>(entity, SwarmTitleButton);
    if (button === undefined) return undefined;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button.action;
}

export function isTitleEntry(world: World, entity: Entity): boolean {
    return enabledTitleActionOf(world, entity) !== undefined;
}

export function clickedTitleAction(world: World): SwarmTitleAction | undefined {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        const action = enabledTitleActionOf(world, clicks[i].target);
        if (action !== undefined) return action;
    }
    return undefined;
}
