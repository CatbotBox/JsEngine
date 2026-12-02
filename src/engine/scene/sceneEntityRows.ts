import type {Entity, World} from "../core";
import {ComponentType} from "../core/componentType";
import type {EntityArchetype} from "../core/entityArchetype";
import {getEntityCreationOrder, getOwner} from "../core/ownership";
import type {AnyCT} from "../util/tokenUtils";
import {EditorOnly} from "./editorOnly";

export interface EntityRow {
    readonly entity: Entity;
    readonly enabled: boolean;
    readonly archetype: EntityArchetype<AnyCT>;
    readonly row: number;
}

export function isEditorOnlyArchetype(archetype: EntityArchetype<AnyCT>): boolean {
    return archetype.getColumn(ComponentType.of(EditorOnly)) !== undefined;
}

export function sceneRowsInCreationOrder(world: World): EntityRow[] {
    const rows: EntityRow[] = [];
    for (const archetype of world.archetypes.values()) {
        if (isEditorOnlyArchetype(archetype)) continue;
        const count = archetype.entityCountIncludingDisabled;
        for (let row = 0; row < count; row++) {
            rows.push({entity: archetype.getEntityAtIndex(row), enabled: archetype.isEntityIndexEnabled(row), archetype, row});
        }
    }
    return rows.sort((a, b) => getEntityCreationOrder(a.entity)! - getEntityCreationOrder(b.entity)!);
}

export function isSceneEntity(world: World, entity: Entity): boolean {
    const archetype = getOwner(world, entity);
    return archetype !== undefined && !isEditorOnlyArchetype(archetype);
}

export function sceneEntitiesInCreationOrder(world: World): Entity[] {
    return sceneRowsInCreationOrder(world).map(row => row.entity);
}
