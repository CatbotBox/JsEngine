import {EntityQuery, NULL_ENTITY} from "../../core";
import type {Entity, EntityCommandBuffer, World} from "../../core";
import {childEntitiesOf, parentEntityOf} from "../../scene/sceneHierarchy";
import {Parent} from "../../translation/parent";
import type {UiFocus} from "../input/uiFocus";
import {focusSettingsOf} from "../input/uiFocusability";
import {acceptsUiInput} from "../input/uiInputTarget";

export const EMITS_CANCEL = true;
export const WITHOUT_CANCEL = false;

const EVERY_PARENTED_ENTITY = {includeEntity: true, includeDisabled: true} as const;

function createParentedQuery(world: World) {
    return new EntityQuery(world, [Parent]);
}

const parentedQueries = new WeakMap<World, ReturnType<typeof createParentedQuery>>();

function parentedQueryOf(world: World): ReturnType<typeof createParentedQuery> {
    let query = parentedQueries.get(world);
    if (query === undefined) parentedQueries.set(world, query = createParentedQuery(world));
    return query;
}

function descendsFrom(world: World, entity: Entity, ancestor: Entity): boolean {
    for (let node = parentEntityOf(world, entity); node !== undefined; node = parentEntityOf(world, node)) {
        if (node === ancestor) return true;
    }
    return false;
}

function destroyListedChildren(world: World, buffer: EntityCommandBuffer, entity: Entity): void {
    const children = childEntitiesOf(world, entity);
    for (let i = 0; i < children.length; i++) destroyListedChildren(world, buffer, children[i]);
    buffer.destroyEntity(entity);
}

export function destroyUiHierarchy(world: World, buffer: EntityCommandBuffer, entity: Entity): void {
    destroyListedChildren(world, buffer, entity);
    parentedQueryOf(world).stream({read: {parent: Parent}}, EVERY_PARENTED_ENTITY).consume(({entity: linked}) => {
        if (descendsFrom(world, linked, entity)) buffer.destroyEntity(linked);
    });
}

export function canTakeUiFocus(world: World, entity: Entity): boolean {
    const entityManager = world.entityManager;
    return entity !== NULL_ENTITY && acceptsUiInput(entityManager, entity) && focusSettingsOf(entityManager, entity) !== undefined;
}

export function returnUiFocus(world: World, focus: UiFocus, entity: Entity): void {
    if (canTakeUiFocus(world, entity)) focus.focus(entity, focus.focusVisible);
    else focus.blur();
}
