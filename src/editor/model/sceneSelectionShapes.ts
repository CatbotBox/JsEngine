import type {Entity} from "../../engine/core";
import {isWithinSubtrees} from "../../engine/ui/tree/hierarchyDrop";
import type {EditorEntityBounds, EditorViewInfo} from "../editorProtocol";

export interface SelectionHierarchy {
    readonly selection: readonly Entity[];

    parentOf(entity: Entity): Entity | null | undefined;
}

export const POINT_MARKER_RADIUS = 1;

export function isPointBounds(bounds: Pick<EditorEntityBounds, "min" | "max">): boolean {
    return bounds.min.every((value, index) => value === bounds.max[index]);
}

export function selectedBoundsOf(info: Pick<EditorViewInfo, "bounds">, selection: readonly Entity[]): EditorViewInfo["bounds"] {
    const selected = new Set(selection);
    return info.bounds.filter(bounds => selected.has(bounds.entity));
}

export function selectedCollidersOf(info: Pick<EditorViewInfo, "colliders">, hierarchy: SelectionHierarchy): EditorViewInfo["colliders"] {
    const selected = new Set(hierarchy.selection);
    return info.colliders.filter(shape => isWithinSubtrees(shape.entity, selected, entity => hierarchy.parentOf(entity)));
}
