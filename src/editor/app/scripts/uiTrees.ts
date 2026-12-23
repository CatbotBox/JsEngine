import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, EntityCommandBuffer, World} from "@jsengine/engine/core";
import {childEntitiesOf} from "@jsengine/engine/scene";
import {UiColorFieldState, UiDropdownState, UiFocus, UiFoldoutState, UiPickerState, UiVectorFieldState} from "@jsengine/engine/ui";
import {widgetOf} from "./inspectorDrawer";

function ownedPartsOf(world: World, entity: Entity): Entity[] {
    const foldout = widgetOf(world, entity, UiFoldoutState);
    const vector = widgetOf(world, entity, UiVectorFieldState);
    const popups = [widgetOf(world, entity, UiDropdownState)?.popup, widgetOf(world, entity, UiColorFieldState)?.popup, widgetOf(world, entity, UiPickerState)?.popup];
    return [
        ...foldout === undefined ? [] : [foldout.header, foldout.title],
        ...vector === undefined ? [] : [...vector.labels, ...vector.values, ...vector.units],
        ...popups.filter((popup): popup is Entity => popup !== undefined && popup !== NULL_ENTITY),
    ];
}

function destroyInto(world: World, buffer: EntityCommandBuffer, entity: Entity, destroyed: Set<Entity>): void {
    if (destroyed.has(entity) || !world.entityManager.exists(entity)) return;
    destroyed.add(entity);
    for (const child of [...childEntitiesOf(world, entity), ...ownedPartsOf(world, entity)]) destroyInto(world, buffer, child, destroyed);
    buffer.destroyEntity(entity);
}

export function returnLostFocus(world: World, target: Entity, closed: Entity = NULL_ENTITY): void {
    const focus = world.resources.getOrCreate(UiFocus), entityManager = world.entityManager;
    const lost = focus.focused === NULL_ENTITY || focus.focused === closed || !entityManager.exists(focus.focused);
    if (lost && target !== NULL_ENTITY && entityManager.exists(target)) focus.focus(target, focus.focusVisible);
}

export function destroyUiTrees(world: World, buffer: EntityCommandBuffer, roots: readonly Entity[]): void {
    const destroyed = new Set<Entity>();
    for (const root of roots) destroyInto(world, buffer, root, destroyed);
    const focus = world.resources.tryGet(UiFocus);
    if (focus !== undefined && destroyed.has(focus.focused)) focus.blur();
}
