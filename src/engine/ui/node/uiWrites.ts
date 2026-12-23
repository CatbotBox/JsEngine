import {commandBufferOf} from "../../core";
import type {Entity, World} from "../../core";
import type {TextColor} from "../../rendering/textColor";
import {UiText} from "./uiText";

export function writeUiText(world: World, entity: Entity, text: string, foregroundOrUnchanged?: TextColor): void {
    const label = world.entityManager.getComponent<UiText>(entity, UiText);
    if (label === undefined) return;
    if (label.text !== text) label.text = text;
    if (foregroundOrUnchanged !== undefined && label.foreground !== foregroundOrUnchanged) label.foreground = foregroundOrUnchanged;
}

export function showUiNode(world: World, entity: Entity, shown: boolean): void {
    const entityManager = world.entityManager;
    if (entityManager.exists(entity) && entityManager.isEnabled(entity) !== shown) commandBufferOf(world).setEnabledState(entity, shown);
}
