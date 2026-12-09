import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent, UiSubmitEvent} from "@jsengine/engine/ui";
import {TanksCoopButton} from "./coopComponents";
import type {TanksCoopAction} from "./coopComponents";

const NO_CLICKS: readonly UiClickEvent[] = [];
const NO_SUBMITS: readonly UiSubmitEvent[] = [];

export function clickedCoopAction(world: World): TanksCoopAction | undefined {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    const entityManager = world.entityManager;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        const target = clicks[i].target;
        const button = entityManager.getComponent<TanksCoopButton>(target, TanksCoopButton);
        if (button !== undefined && entityManager.getComponent<UiInteractable>(target, UiInteractable)?.disabled !== true) return button.action;
    }
    return undefined;
}

export function submitted(world: World, entity: Entity): boolean {
    const submits = world.resources.tryGet(UiEvents)?.of("submit") ?? NO_SUBMITS;
    for (let i = 0; i < submits.length; i++) {
        if (submits[i].target === entity) return true;
    }
    return false;
}

export function focusedWhenShown(world: World, entity: Entity): boolean {
    const tree = world.resources.tryGet(UiTreeIndex);
    if (entity === NULL_ENTITY || tree === undefined || tree.indexOf(entity) === NOT_IN_TREE) return false;
    world.resources.getOrCreate(UiFocus).focus(entity);
    return true;
}
