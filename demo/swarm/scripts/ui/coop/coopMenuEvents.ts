import {commandBufferOf, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityQuery, World} from "@jsengine/engine/core";
import {PointerButton} from "@jsengine/engine/input";
import {NOT_IN_TREE, UiEvents, UiFocus, UiInteractable, UiTreeIndex} from "@jsengine/engine/ui";
import type {UiClickEvent, UiSubmitEvent} from "@jsengine/engine/ui";
import {SwarmCoopAction, SwarmCoopButton} from "./coopComponents";

const NO_CLICKS: readonly UiClickEvent[] = [];
const NO_SUBMITS: readonly UiSubmitEvent[] = [];
const TITLE_BUTTON_ROWS = {read: {button: SwarmCoopButton}};
const EVERY_TITLE_BUTTON = {includeEntity: true, includeDisabled: true} as const;
const SHOWN = true;

export function clickedCoopAction(world: World): SwarmCoopAction | undefined {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    const entityManager = world.entityManager;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        const target = clicks[i].target;
        const button = entityManager.getComponent<SwarmCoopButton>(target, SwarmCoopButton);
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

export function showTitleCoopButtons(world: World, buttons: EntityQuery<(typeof SwarmCoopButton)[]>): void {
    const entityManager = world.entityManager;
    buttons.stream(TITLE_BUTTON_ROWS, EVERY_TITLE_BUTTON).consume(({entity, button}) => {
        if (button.action === SwarmCoopAction.Open && !entityManager.isEnabled(entity)) commandBufferOf(world).setEnabledState(entity, SHOWN);
    });
}

export function focusedWhenShown(world: World, entity: Entity): boolean {
    const tree = world.resources.tryGet(UiTreeIndex);
    if (entity === NULL_ENTITY || tree === undefined || tree.indexOf(entity) === NOT_IN_TREE) return false;
    world.resources.getOrCreate(UiFocus).focus(entity);
    return true;
}
