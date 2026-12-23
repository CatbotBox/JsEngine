import {isSceneJsonObject, PARENT_COMPONENT_NAME, refersToEntities, SCENE_INSTANCE_COMPONENT_NAME} from "../../engine/scene";
import type {ComponentSchemaRegistry, FieldType, SceneDocument, SceneFieldValues, SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {componentOverridePath, entityPropertyPath, fieldOverridePath, prefabIdInPath, ROOT_ENTITY_PATH} from "../model/prefabInstancePaths";
import {indicesParentsFirst, prefabEntityPath} from "./prefabDocumentTree";
import type {DocumentTree} from "./prefabDocumentTree";
import {matchPrefabEntities, overridesRecordedIn, PREFAB_INSTANCE_COMPONENT_NAME} from "./prefabMatching";

export const ROOT_DEFAULT_OVERRIDE_TYPES: readonly string[] = ["LocalPosition", "LocalRotation"];
export const ENTITY_NAME_PROPERTY = "@name";
export const ENTITY_ENABLED_PROPERTY = "@enabled";
export const ENTITY_REMOVED_PROPERTY = "@removed";
export const CHILDREN_ADDED_PROPERTY = "@added";
const OUTSIDE_REFERENCE = "<outside>";
const NO_REFERENCE = null;

export function isComparedComponent(typeName: string, isRoot: boolean): boolean {
    if (typeName === PREFAB_INSTANCE_COMPONENT_NAME || typeName === SCENE_INSTANCE_COMPONENT_NAME) return false;
    return !isRoot || (typeName !== PARENT_COMPONENT_NAME && !ROOT_DEFAULT_OVERRIDE_TYPES.includes(typeName));
}

function nearlyEqual(a: SceneJsonValue, b: SceneJsonValue): boolean {
    if (a === b) return true;
    if (typeof a === "number" && typeof b === "number") return Math.fround(a) === Math.fround(b);
    if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((element, index) => nearlyEqual(element, b[index]));
    if (!isSceneJsonObject(a) || !isSceneJsonObject(b)) return false;
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) return false;
    return keys.every(key => b[key] !== undefined && nearlyEqual(a[key], b[key]));
}

class ComparedDocument {
    public constructor(private readonly tree: DocumentTree, private readonly referenceTo: (index: number) => string | null) {
    }

    public referencedPath(value: SceneJsonValue): SceneJsonValue {
        if (typeof value !== "number") return value;
        const index = this.tree.indexById.get(value);
        return index === undefined ? OUTSIDE_REFERENCE : this.referenceTo(index);
    }

    public withReferencedPaths(type: FieldType, value: SceneJsonValue): SceneJsonValue {
        switch (type.kind) {
            case "entity":
                return this.referencedPath(value);
            case "list":
                return Array.isArray(value) ? value.map(element => this.withReferencedPaths(type.element, element)) : value;
            case "struct": {
                if (!isSceneJsonObject(value)) return value;
                const resolved: SceneJsonObject = {...value};
                for (const member of type.fields) {
                    const memberValue = value[member.key];
                    if (memberValue !== undefined && refersToEntities(member)) resolved[member.key] = this.withReferencedPaths(member, memberValue);
                }
                return resolved;
            }
            default:
                return value;
        }
    }
}

function fieldValuesDiffer(
    registry: ComponentSchemaRegistry,
    typeName: string,
    key: string,
    prefab: ComparedDocument,
    prefabValue: SceneJsonValue,
    instance: ComparedDocument,
    instanceValue: SceneJsonValue,
): boolean {
    const field = registry.byName(typeName)?.fields.find(candidate => candidate.key === key);
    if (field !== undefined && refersToEntities(field)) {
        return !nearlyEqual(prefab.withReferencedPaths(field, prefabValue), instance.withReferencedPaths(field, instanceValue));
    }
    return !nearlyEqual(prefabValue, instanceValue);
}

function diffComponents(
    registry: ComponentSchemaRegistry,
    path: string,
    isRoot: boolean,
    prefab: ComparedDocument,
    prefabComponents: {readonly [typeName: string]: SceneFieldValues},
    instance: ComparedDocument,
    instanceComponents: {readonly [typeName: string]: SceneFieldValues},
    overrides: string[],
): void {
    const typeNames = [...Object.keys(instanceComponents), ...Object.keys(prefabComponents).filter(name => instanceComponents[name] === undefined)];
    for (const typeName of typeNames) {
        if (!isComparedComponent(typeName, isRoot)) continue;
        const prefabFields = prefabComponents[typeName];
        const instanceFields = instanceComponents[typeName];
        if (prefabFields === undefined || instanceFields === undefined) {
            overrides.push(componentOverridePath(path, typeName));
            continue;
        }
        const keys = [...Object.keys(instanceFields), ...Object.keys(prefabFields).filter(key => instanceFields[key] === undefined)];
        for (const key of keys) {
            const prefabValue = prefabFields[key], instanceValue = instanceFields[key];
            const differs = prefabValue === undefined || instanceValue === undefined
                || fieldValuesDiffer(registry, typeName, key, prefab, prefabValue, instance, instanceValue);
            if (differs) overrides.push(fieldOverridePath(path, typeName, key));
        }
    }
}

export function diffPrefabOverrides(prefabDocument: SceneDocument, instanceDocument: SceneDocument, registry: ComponentSchemaRegistry): string[] {
    const match = matchPrefabEntities(prefabDocument, instanceDocument);
    const {prefabTree, instanceTree, instanceIndexOf, prefabIndexOf, leftoverPrefabIdOf} = match;
    const pathOf = (prefabIndex: number) => prefabEntityPath(prefabDocument, prefabTree, prefabIndex);
    const prefab = new ComparedDocument(prefabTree, index => instanceIndexOf.has(index) ? pathOf(index) : NO_REFERENCE);
    const instance = new ComparedDocument(instanceTree, index => {
        const prefabIndex = prefabIndexOf.get(index);
        return prefabIndex === undefined ? OUTSIDE_REFERENCE : pathOf(prefabIndex);
    });
    const overrides: string[] = [];
    for (const prefabIndex of indicesParentsFirst(prefabTree)) {
        const path = pathOf(prefabIndex);
        const isRoot = path === ROOT_ENTITY_PATH;
        const prefabRecord = prefabDocument.entities[prefabIndex];
        const instanceIndex = instanceIndexOf.get(prefabIndex);
        if (instanceIndex === undefined) {
            if (match.listedPrefabIds.has(prefabRecord.id)) overrides.push(entityPropertyPath(path, ENTITY_REMOVED_PROPERTY));
            continue;
        }
        const instanceRecord = instanceDocument.entities[instanceIndex];
        if (!isRoot && prefabRecord.name !== instanceRecord.name) overrides.push(entityPropertyPath(path, ENTITY_NAME_PROPERTY));
        if (prefabRecord.enabled !== instanceRecord.enabled) overrides.push(entityPropertyPath(path, ENTITY_ENABLED_PROPERTY));
        diffComponents(registry, path, isRoot, prefab, prefabRecord.components, instance, instanceRecord.components, overrides);
        const hasAdded = instanceTree.childrenOf(instanceIndex).some(child => !prefabIndexOf.has(child) && !leftoverPrefabIdOf.has(child));
        if (hasAdded) overrides.push(entityPropertyPath(path, CHILDREN_ADDED_PROPERTY));
    }
    const leftoverIds = new Set(leftoverPrefabIdOf.values());
    const recorded = overridesRecordedIn(instanceDocument.entities[instanceTree.roots[0]]);
    return [...overrides, ...recorded.filter(path => leftoverIds.has(prefabIdInPath(path)))];
}
