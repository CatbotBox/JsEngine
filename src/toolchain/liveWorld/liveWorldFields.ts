import type {ComponentSchemaRegistry} from "../../engine/scene";
import type {EditorEntitySummary, ListEntitiesResult} from "../../editor/editorProtocol";
import {usageError} from "../cliArguments";
import {closeMatchHint} from "../projectData/closeMatchHint";
import {fieldAtPath, fieldPathText, parseFieldPath} from "../projectData/fieldPath";
import type {FieldPath} from "../projectData/fieldPath";
import {fieldTypeAt, labelUnder, valueAtOrNone, withValueAt} from "../projectData/fieldPathWrites";
import {FieldValueChecker, parseValueArgument} from "../projectData/fieldValueJson";
import {jsonValueNode} from "../projectData/jsonValueTree";
import type {EditOutcome} from "../projectData/sceneEdits";
import {jsonText} from "../projectData/textTree";
import type {Inspection} from "../projectData/textTree";
import type {LiveWorldConnection} from "./liveWorldConnection";
import {componentOfEntity, liveEntityLabel, liveEntityNamed, THE_WORLD} from "./liveWorldInspection";

export interface LiveComponentPath {
    readonly typeName: string;
    readonly keyOrNone: string | undefined;
    readonly subPath: FieldPath;
    readonly path: FieldPath;
}

export interface LiveFieldWrite {
    readonly registry: ComponentSchemaRegistry;
    readonly projectFolder: string;
    readonly list: ListEntitiesResult;
}

const TYPE_SEGMENT = 0;
const KEY_SEGMENT = 1;
const SUB_PATH_START = 2;

export function liveComponentPathOf(text: string): LiveComponentPath {
    const path = parseFieldPath(text);
    const typeName = path[TYPE_SEGMENT];
    const key = path[KEY_SEGMENT];
    if (typeof typeName !== "string" || typeof key === "number") throw usageError(`"${text}" names no component or field; give Type or Type.key, e.g. LocalPosition.xyz`);
    return {typeName, keyOrNone: key, subPath: path.slice(SUB_PATH_START), path};
}

function entityJson(entity: EditorEntitySummary): object {
    return {id: entity.entity, name: entity.name};
}

export async function inspectLiveField(connection: LiveWorldConnection, entity: EditorEntitySummary, address: LiveComponentPath, key: string): Promise<Inspection> {
    const {typeName, subPath, path} = address;
    const component = componentOfEntity(await connection.request({op: "getEntity", entity: entity.entity}), typeName);
    const keys = Object.keys(component.fields);
    if (!component.inspectable) throw usageError(`${typeName} is not inspectable; it has no fields to read`);
    if (!keys.includes(key)) throw usageError(`${typeName} has no field "${key}"${closeMatchHint(key, keys)}`);
    const {value} = await connection.request({op: "getField", entity: entity.entity, typeName, key});
    const shown = fieldAtPath(value, subPath, `${liveEntityLabel(entity)} ${typeName}.${key}`).value;
    const fieldLabel = fieldPathText(path);
    return {json: {entity: entityJson(entity), field: fieldLabel, value: shown}, nodes: [jsonValueNode(`${liveEntityLabel(entity)} ${fieldLabel}`, shown)]};
}

export async function setLiveField(connection: LiveWorldConnection, write: LiveFieldWrite, entityNameOrId: string, pathText: string, valueText: string): Promise<EditOutcome> {
    const {registry, projectFolder, list} = write;
    const entity = liveEntityNamed(list.entities, entityNameOrId);
    const {typeName, keyOrNone: key, subPath, path} = liveComponentPathOf(pathText);
    if (key === undefined) throw usageError(`"${pathText}" names no field; give Type.key, e.g. LocalPosition.xyz`);
    const schema = registry.byName(typeName);
    if (schema === undefined) throw usageError(`the project has no component type "${typeName}"${closeMatchHint(typeName, new Set([...entity.componentTypeNames, ...registry.schemas.map(candidate => candidate.name)]))}`);
    if (!entity.componentTypeNames.includes(typeName)) throw usageError(`${liveEntityLabel(entity)} has no ${typeName}${closeMatchHint(typeName, entity.componentTypeNames)}`);
    if (schema.persistence !== "fields") throw usageError(`${typeName} has no fields to set`);
    const field = schema.fields.find(candidate => candidate.key === key);
    if (field === undefined) throw usageError(`${typeName} has no field "${key}"${closeMatchHint(key, schema.fields.map(candidate => candidate.key))}`);
    const fieldLabel = fieldPathText(path);
    const checker = new FieldValueChecker({registry, projectFolder, entityIds: new Set(list.entities.map(candidate => candidate.entity)), entitiesHolder: THE_WORLD});
    const canonical = checker.canonical(fieldTypeAt(field, subPath, `${typeName}.${key}`), parseValueArgument(valueText), fieldLabel);
    const current = (await connection.request({op: "getField", entity: entity.entity, typeName, key})).value;
    const previous = valueAtOrNone(current, subPath) ?? null;
    const value = withValueAt(current, subPath, canonical, labelUnder(`${liveEntityLabel(entity)} ${typeName}.${key}`));
    await connection.request({op: "setField", entity: entity.entity, typeName, key, value});
    return {
        summary: `set ${liveEntityLabel(entity)} ${fieldLabel} = ${jsonText(canonical)} (was ${jsonText(previous)})`,
        json: {op: "set", entity: entityJson(entity), field: fieldLabel, value: canonical, previous},
    };
}
