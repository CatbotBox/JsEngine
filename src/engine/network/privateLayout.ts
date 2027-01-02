import type {Component} from "../core/component";
import {ComponentType} from "../core/componentType";
import type {ComponentSchema} from "../scene/fieldSchema";
import {isPrivateSchema} from "./privateComponent";
import {privateFieldsText, requirePrivateType} from "./privateValues";

export interface PrivateComponentLayout {
    readonly index: number;
    readonly schema: ComponentSchema;
    readonly type: ComponentType<Component>;
}

const COMPONENT_SEPARATOR = "|";

function requirePrivate(schema: ComponentSchema): ComponentSchema {
    for (const field of schema.fields) {
        if (field.replicated !== undefined) throw new Error(`Component schema "${schema.name}" is private, so its field "${field.key}" cannot also be replicated to everybody`);
        requirePrivateType(field, `Component schema "${schema.name}": field "${field.key}"`);
    }
    return schema;
}

export function privateComponentsOf(schemas: readonly ComponentSchema[]): readonly PrivateComponentLayout[] {
    return schemas.filter(isPrivateSchema).sort((a, b) => a.name < b.name ? -1 : 1).map((schema, index) => ({index, schema: requirePrivate(schema), type: ComponentType.of(schema.ctor)}));
}

export function privateLayoutText(components: readonly PrivateComponentLayout[]): string {
    return components.map(({schema}) => `${schema.name}(${privateFieldsText(schema.fields)})`).join(COMPONENT_SEPARATOR);
}
