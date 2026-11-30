import type {ComponentSchema} from "../scene/fieldSchema";

export function isInputCommandSchema(schema: ComponentSchema): boolean {
    return (schema.ctor as {readonly isInputCommand?: unknown}).isInputCommand === true;
}
