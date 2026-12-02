import type {Entity} from "@jsengine/engine/core";
import type {EditorComponentDescription} from "../../editorProtocol";
import {fieldShapeKey} from "../../model/compoundFieldShapes";
import {fieldValuesOf} from "../../model/multiSelection";
import type {SharedComponent} from "../../model/multiSelection";

function componentShapeKey(component: SharedComponent, schema: EditorComponentDescription | undefined): string {
    return (schema?.fields ?? []).map(field => fieldShapeKey(field, fieldValuesOf(component, field.key))).join(",");
}

export function inspectorStructureKey(entities: readonly Entity[], components: readonly SharedComponent[], schemas: ReadonlyMap<string, EditorComponentDescription>): string {
    return `${entities.join(",")}|${components.map(component => `${component.typeName}/${component.inspectable}/${component.inferred}/${componentShapeKey(component, schemas.get(component.typeName))}`).join(",")}`;
}
