import {isSceneJsonObject} from "../../engine/scene/sceneDocument";
import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {inlineStructOf, structAt} from "./schemaStructs";
import type {SchemaDocument, SchemaStructPath} from "./schemaStructs";
import {isListSpelling, withoutNullable} from "./schemaTypeChoices";

function mapThroughLists(spelling: SceneJsonValue, value: SceneJsonValue, map: (element: SceneJsonValue, spelling: SceneJsonValue) => SceneJsonValue): SceneJsonValue {
    if (!isListSpelling(spelling)) return map(value, spelling);
    return Array.isArray(value) ? value.map(element => mapThroughLists(spelling[0], element, map)) : value;
}

function mapAtKeys(struct: SceneJsonObject, value: SceneJsonValue, keys: readonly string[], transform: (value: SceneJsonObject) => SceneJsonObject): SceneJsonValue {
    if (!isSceneJsonObject(value)) return value;
    if (keys.length === 0) return transform(value);
    const [key, ...rest] = keys;
    const inner = inlineStructOf(struct[key]);
    if (inner === undefined || value[key] === undefined) return value;
    return {...value, [key]: mapThroughLists(struct[key], value[key], element => mapAtKeys(inner, element, rest, transform))};
}

function mapMembers(types: SceneJsonObject, struct: SceneJsonObject, value: SceneJsonValue, entry: string, transform: (value: SceneJsonObject) => SceneJsonObject): SceneJsonValue {
    if (!isSceneJsonObject(value)) return value;
    const mapped: SceneJsonObject = {};
    for (const key of Object.keys(value)) mapped[key] = struct[key] === undefined ? value[key] : mapNamedUsages(types, struct[key], value[key], entry, transform);
    return mapped;
}

function mapNamedUsages(types: SceneJsonObject, spelling: SceneJsonValue, value: SceneJsonValue, entry: string, transform: (value: SceneJsonObject) => SceneJsonObject): SceneJsonValue {
    return mapThroughLists(spelling, value, (element, elementSpelling) => {
        if (isSceneJsonObject(elementSpelling)) return mapMembers(types, elementSpelling, element, entry, transform);
        if (typeof elementSpelling !== "string") return element;
        const name = withoutNullable(elementSpelling);
        const definition = types[name];
        if (!isSceneJsonObject(definition)) return element;
        const inner = mapMembers(types, definition, element, entry, transform);
        return name === entry && isSceneJsonObject(inner) ? transform(inner) : inner;
    });
}

export function mapStructValues(document: SchemaDocument, at: SchemaStructPath, transform: (value: SceneJsonObject) => SceneJsonObject): SceneJsonObject {
    if (at.typesEntry === undefined) return mapAtKeys(document.schema, document.fields, at.keys, transform) as SceneJsonObject;
    const entry = structAt(document, {typesEntry: at.typesEntry, keys: []});
    const atStruct = (value: SceneJsonObject): SceneJsonObject => mapAtKeys(entry, value, at.keys, transform) as SceneJsonObject;
    return mapMembers(document.types, document.schema, document.fields, at.typesEntry, atStruct) as SceneJsonObject;
}
