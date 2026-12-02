export const PARENT_COMPONENT_NAME = "Parent";
export const PARENT_ENTITY_KEY = "entity";

export function componentPath(index: number, componentName: string): string {
    return `entities[${index}].components.${componentName}`;
}

export function resourcePath(resourceName: string): string {
    return `resources.${resourceName}`;
}
