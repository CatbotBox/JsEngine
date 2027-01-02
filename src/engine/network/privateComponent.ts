import type {ComponentSchema} from "../scene/fieldSchema";

export function isPrivateSchema(schema: ComponentSchema): boolean {
    return (schema.ctor as {readonly isPrivate?: unknown}).isPrivate === true;
}
