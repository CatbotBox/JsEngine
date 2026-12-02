import {Component, NULL_ENTITY} from "../../core";
import type {Entity, World} from "../../core";
import {UiFoldout} from "./uiFoldout";

export type UiFoldoutPartRole = "header" | "title";

export const UI_FOLDOUT_PART_ROLES: Readonly<Record<UiFoldoutPartRole, UiFoldoutPartRole>> = {header: "header", title: "title"};

export class UiFoldoutPart extends Component {
    public foldout: Entity = NULL_ENTITY;
    public role: UiFoldoutPartRole = UI_FOLDOUT_PART_ROLES.header;
}

export function foldoutOfHeader(world: World, entity: Entity): Entity {
    const entityManager = world.entityManager;
    if (entity === NULL_ENTITY || !entityManager.exists(entity)) return NULL_ENTITY;
    const part = entityManager.getComponent<UiFoldoutPart>(entity, UiFoldoutPart);
    if (part?.role !== UI_FOLDOUT_PART_ROLES.header || !entityManager.exists(part.foldout)) return NULL_ENTITY;
    return entityManager.hasComponent(part.foldout, UiFoldout) ? part.foldout : NULL_ENTITY;
}
