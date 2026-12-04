import type {World} from "@jsengine/engine/core";
import {draggedTreeKeys} from "@jsengine/engine/ui";
import type {UiDragDrop} from "@jsengine/engine/ui";
import type {DragPayload, EditorWorkspace} from "../../model/editorWorkspace";
import {draggedEntitiesOf, HIERARCHY_DRAG_KIND} from "./hierarchyDropTargets";
import {PROJECT_ASSET_DRAG_KIND} from "./projectAssetDragKind";

export function draggedPayloadOf(world: World, session: Readonly<UiDragDrop>, workspace: EditorWorkspace | undefined): DragPayload | undefined {
    if (session.kind === PROJECT_ASSET_DRAG_KIND) return workspace?.drag?.kind === "asset" ? workspace.drag : undefined;
    if (session.kind !== HIERARCHY_DRAG_KIND) return undefined;
    const entities = draggedEntitiesOf(draggedTreeKeys(world, session.source));
    return entities === undefined || entities.length === 0 ? undefined : {kind: "entities", entities};
}
