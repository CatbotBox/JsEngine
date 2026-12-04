import {isSceneJsonObject, refersToEntities} from "../../engine/scene";
import type {ComponentSchemaRegistry, FieldSchema, FieldType, SceneDocument, SceneFieldValues, SceneJsonObject, SceneJsonValue} from "../../engine/scene";

export interface EntityReference {
    readonly id: number;
    readonly path: string;
    readonly nullable: boolean;
}

export type ReferenceReplacement = (reference: EntityReference) => SceneJsonValue;

const MEMBER_SEPARATOR = ".";

function replacedIn(type: FieldType, value: SceneJsonValue, path: string, replace: ReferenceReplacement): SceneJsonValue {
    switch (type.kind) {
        case "entity":
            return typeof value === "number" ? replace({id: value, path, nullable: type.nullable}) : value;
        case "list":
            return Array.isArray(value) ? value.map((element, index) => replacedIn(type.element, element, `${path}${MEMBER_SEPARATOR}${index}`, replace)) : value;
        case "struct": {
            if (!isSceneJsonObject(value)) return value;
            const replaced: SceneJsonObject = {...value};
            for (const member of type.fields) {
                const memberValue = value[member.key];
                if (memberValue !== undefined && refersToEntities(member)) replaced[member.key] = replacedIn(member, memberValue, `${path}${MEMBER_SEPARATOR}${member.key}`, replace);
            }
            return replaced;
        }
        default:
            return value;
    }
}

function replacedFields(fields: readonly FieldSchema[] | undefined, values: SceneFieldValues, path: string, replace: ReferenceReplacement): SceneFieldValues {
    if (fields === undefined || !fields.some(refersToEntities)) return values;
    const replaced: SceneFieldValues = {...values};
    for (const field of fields) {
        const value = values[field.key];
        if (value !== undefined && refersToEntities(field)) replaced[field.key] = replacedIn(field, value, `${path}${MEMBER_SEPARATOR}${field.key}`, replace);
    }
    return replaced;
}

export function withEntityReferencesReplaced(registry: ComponentSchemaRegistry, document: SceneDocument, replace: ReferenceReplacement): SceneDocument {
    const entities = document.entities.map(record => {
        const components: {[typeName: string]: SceneFieldValues} = {};
        for (const [typeName, values] of Object.entries(record.components)) {
            components[typeName] = replacedFields(registry.byName(typeName)?.fields, values, `${record.id} ${typeName}`, replace);
        }
        return {...record, components};
    });
    if (document.resources === undefined) return {...document, entities};
    const resources: {[resourceName: string]: SceneFieldValues} = {};
    for (const [typeName, values] of Object.entries(document.resources)) {
        resources[typeName] = replacedFields(registry.resourceByName(typeName)?.fields, values, `resources ${typeName}`, replace);
    }
    return {...document, entities, resources};
}
