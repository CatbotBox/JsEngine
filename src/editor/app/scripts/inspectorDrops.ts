import type {Entity, World} from "@jsengine/engine/core";
import type {UiDragDrop, UiDropValidator} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";
import {draggedPayloadOf} from "./projectDragPayload";

const ACCEPTED = true;

export class FieldBindingDrops implements UiDropValidator {
    public constructor(private readonly _world: World, private readonly _bindingOf: (widget: Entity) => InspectorFieldBinding | undefined, private readonly _workspace: () => EditorWorkspace | undefined) {
    }

    public acceptsDrop(target: Entity, _index: number, _zone: unknown, session: Readonly<UiDragDrop>): boolean {
        const binding = this._bindingOf(target);
        if (binding === undefined) return ACCEPTED;
        const drag = draggedPayloadOf(this._world, session, this._workspace());
        return drag !== undefined && binding.acceptsDrop(target, drag);
    }
}
