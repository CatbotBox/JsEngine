import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import type {EditorFieldTypeDescription} from "../../editorProtocol";
import {NO_FIELD_DRAWERS} from "../../model/fieldDrawerExtensions";
import type {FieldDrawerFactories} from "../../model/fieldDrawerExtensions";
import type {FieldDrawerFactory} from "../../project/editorExtensions";

export class EditorAppFieldDrawers extends Resource {
    public factories: FieldDrawerFactories = NO_FIELD_DRAWERS;
}

export function fieldTypeNameOf(field: EditorFieldTypeDescription): string | undefined {
    return "typeName" in field ? field.typeName : undefined;
}

export function fieldDrawerFactoryOf(world: World, field: EditorFieldTypeDescription): FieldDrawerFactory | undefined {
    const typeName = fieldTypeNameOf(field);
    return typeName === undefined ? undefined : world.resources.tryGet(EditorAppFieldDrawers)?.factories.get(typeName);
}
