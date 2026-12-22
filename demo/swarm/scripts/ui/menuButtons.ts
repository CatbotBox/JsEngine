import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, Entity, World} from "@jsengine/engine/core";
import {Key, PointerButton} from "@jsengine/engine/input";
import type {Input} from "@jsengine/engine/input";
import type {ProjectInputActions} from "../../generated/inputActions";
import {UiEvents, UiInteractable} from "@jsengine/engine/ui";
import type {UiClickEvent} from "@jsengine/engine/ui";

const NO_CLICKS: readonly UiClickEvent[] = [];

interface MenuButton<Action> extends Component {
    readonly action: Action;
}

type MenuButtonCtor<Action> = new () => MenuButton<Action>;

export function enabledMenuActionOf<Action>(world: World, entity: Entity, buttonCtor: MenuButtonCtor<Action>): Action | undefined {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return undefined;
    const button = entityManager.getComponent<MenuButton<Action>>(entity, buttonCtor);
    if (button === undefined) return undefined;
    return entityManager.getComponent<UiInteractable>(entity, UiInteractable)?.disabled === true ? undefined : button.action;
}

export function clickedMenuAction<Action>(world: World, buttonCtor: MenuButtonCtor<Action>): Action | undefined {
    const clicks = world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS;
    for (let i = 0; i < clicks.length; i++) {
        if (clicks[i].button !== PointerButton.Left) continue;
        const action = enabledMenuActionOf(world, clicks[i].target, buttonCtor);
        if (action !== undefined) return action;
    }
    return undefined;
}

export function clickedEntity(world: World): Entity {
    for (const click of world.resources.tryGet(UiEvents)?.of("click") ?? NO_CLICKS) if (click.button === PointerButton.Left) return click.target;
    return NULL_ENTITY;
}

export function activatedByRepeat(input: Input): boolean {
    return input.events.some(event => event.type === "keyDown" && event.repeat && (event.key === Key.Enter || event.key === Key.Space));
}

export function padConfirms(input: Input, actions: ProjectInputActions): boolean {
    return input.actionPressed(actions.menuConfirm) && !input.tapped;
}
