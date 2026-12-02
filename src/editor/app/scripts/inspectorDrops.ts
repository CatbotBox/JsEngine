import type {Entity, World} from "@jsengine/engine/core";
import {draggedTreeKeys} from "@jsengine/engine/ui";
import type {UiDragDrop, UiDropValidator} from "@jsengine/engine/ui";
import {draggedEntitiesOf} from "./hierarchyDropTargets";
import type {EditorAppInspectorPanel} from "./inspectorPanelState";

const ACCEPTED = true;
const DROPPED_ENTITY_COUNT = 1;
const NO_ENTITIES: readonly Entity[] = [];

export function draggedHierarchyEntities(world: World, source: Entity): readonly Entity[] {
    return draggedEntitiesOf(draggedTreeKeys(world, source)) ?? NO_ENTITIES;
}

export class EditorAppInspectorDrops implements UiDropValidator {
    public constructor(private readonly _world: World, private readonly _panel: () => EditorAppInspectorPanel) {
    }

    public acceptsDrop(target: Entity, _index: number, _zone: unknown, session: Readonly<UiDragDrop>): boolean {
        if (!this._panel().bindingsByWidget.has(target)) return ACCEPTED;
        return draggedHierarchyEntities(this._world, session.source).length === DROPPED_ENTITY_COUNT;
    }
}
