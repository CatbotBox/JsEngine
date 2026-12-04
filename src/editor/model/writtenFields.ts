export const NAME_FIELD = "@name";
export const ENABLED_FIELD = "@enabled";
export const PARENT_FIELD = "@parent";
export const EXISTS_FIELD = "@exists";
export const CHILDREN_FIELD = "@children";

const COMPONENT_FIELD_SEPARATOR = ".";
const ENTITY_PROPERTY_PREFIX = "@";

export function componentField(typeName: string, key: string): string {
    return typeName + COMPONENT_FIELD_SEPARATOR + key;
}

export function isPresenceField(field: string): boolean {
    return !field.startsWith(ENTITY_PROPERTY_PREFIX) && !field.includes(COMPONENT_FIELD_SEPARATOR);
}

export function isFieldOfComponent(field: string, typeName: string): boolean {
    return field.startsWith(typeName + COMPONENT_FIELD_SEPARATOR);
}
