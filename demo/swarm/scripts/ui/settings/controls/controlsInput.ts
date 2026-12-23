import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {Key, PointerButton} from "@jsengine/engine/input";
import type {Input} from "@jsengine/engine/input";
import {UiEvents} from "@jsengine/engine/ui";

export function clickedEntity(world: World): Entity {
    return world.resources.tryGet(UiEvents)?.of("click").find(click => click.button === PointerButton.Left)?.target ?? NULL_ENTITY;
}

export function activatedByRepeat(input: Input): boolean {
    return input.events.some(event => event.type === "keyDown" && event.repeat && (event.key === Key.Enter || event.key === Key.Space));
}
