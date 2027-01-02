import type {Component, ComponentCtor} from "../../engine/core";
import {ComponentType} from "../../engine/core/componentType";
import {isEntityField, isSceneJsonObject, nextEntityIdOf, PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY, withNextEntityId} from "../../engine/scene";
import type {ComponentSchema, ComponentSchemaRegistry, SceneDocument, SceneEntityRecord, SceneFieldValues, SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import {LocalToWorld} from "../../engine/translation/localToWorld";
import {LocalPosition} from "../../engine/translation/localPosition";
import {usageError} from "../cliArguments";
import {limitedNames} from "../output/textLimits";
import {SCHEMAS_COMMAND, validNamesHint} from "./closeMatchHint";
import {fieldPathText, parseFieldPath} from "./fieldPath";
import {fieldTypeAt, valueAtOrNone, withValueAt} from "./fieldPathWrites";
import {ENTITIES_OF_THE_FILE, FieldValueChecker} from "./fieldValueJson";
import {PrefabOverrideRefresh} from "./prefabOverrideRefresh";
import {withComponentInRegistryOrder, withoutComponent} from "./sceneComponentOrder";
import {parentIdOf, sceneEntityNamed} from "./sceneEntities";
import {withEntityReferencesReplaced} from "./sceneEntityReferences";
import {entityLabel} from "./sceneInspection";
import {SceneTransforms} from "./sceneReparentTransforms";
import {placedInGroup, siblingGroupsOf, subtreeIdsOf, withSiblingOrder} from "./sceneSiblingOrder";
import type {ParentKey} from "./sceneSiblingOrder";
import {encodedFieldDefaults} from "./schemaDefaults";
import {jsonText} from "./textTree";
import {valueChangeText} from "./valueChangeText";

export interface SceneEditTarget {
    readonly registry: ComponentSchemaRegistry;
    readonly projectFolder: string;
    readonly documentLabel: string;
}

export interface EditOutcome {
    readonly summary: string;
    readonly json: object;
}

const TYPE_SEGMENT = 0;
const KEY_SEGMENT = 1;
const SUB_PATH_START = 2;
const ROOT: ParentKey = undefined;
const UNNAMED = null;
const ID_SEPARATOR = ", ";
const MAX_ENTITIES_NAMED = 12;
const COMPONENTS_OF_A_NEW_ENTITY: readonly ComponentCtor<Component>[] = [LocalPosition, LocalToWorld];

function entityJson(record: SceneEntityRecord): object {
    return {id: record.id, name: record.name};
}

function nameOrUnnamed(name: string): string | null {
    return name.length === 0 ? UNNAMED : name;
}

function reparentHint(typeName: string): string {
    return `${typeName} links an entity to its parent; use jsengine data reparent instead`;
}

export class SceneDocumentEditor {
    private current: SceneDocument;
    private readonly touched = new Set<number>();
    private readonly transforms: SceneTransforms;

    public constructor(document: SceneDocument, private readonly target: SceneEditTarget) {
        this.current = document;
        this.transforms = new SceneTransforms(target.registry);
    }

    public edited(): SceneDocument {
        const ids = new Set(this.current.entities.map(record => record.id));
        const touched = [...this.touched].filter(id => ids.has(id));
        return new PrefabOverrideRefresh(this.target.registry, this.target.projectFolder).refreshedAround(this.current, touched);
    }

    public setField(entityNameOrId: string, fieldPathArgument: string, value: SceneJsonValue): EditOutcome {
        const record = this.entity(entityNameOrId);
        const path = parseFieldPath(fieldPathArgument);
        const typeName = path[TYPE_SEGMENT];
        const key = path[KEY_SEGMENT];
        if (typeof typeName !== "string" || typeof key !== "string") throw usageError(`"${fieldPathArgument}" names no field; give Type.key, e.g. LocalPosition.xyz`);
        if (typeName === PARENT_COMPONENT_NAME) throw usageError(reparentHint(typeName));
        const schema = this.fieldsSchemaOf(record, typeName);
        const field = schema.fields.find(candidate => candidate.key === key);
        if (field === undefined) throw usageError(`${typeName} has no field "${key}"${validNamesHint(key, schema.fields.map(candidate => candidate.key))}`);
        const subPath = path.slice(SUB_PATH_START);
        const fieldLabel = fieldPathText(path);
        const type = fieldTypeAt(field, subPath, `${typeName}.${key}`);
        const canonical = this.checker().canonical(type, value, fieldLabel);
        const stored = record.components[typeName];
        const previous = valueAtOrNone(stored, [key, ...subPath]) ?? null;
        const updated = withValueAt(stored, [key, ...subPath], canonical, pathSoFar => `${entityLabel(record)} ${fieldPathText([typeName, ...pathSoFar])}`) as SceneFieldValues;
        const fields = stored[key] === undefined ? this.inSchemaOrder(schema, updated) : updated;
        this.replace({...record, components: {...record.components, [typeName]: fields}});
        this.touched.add(record.id);
        return {
            summary: valueChangeText(`${entityLabel(record)} ${fieldLabel}`, canonical, previous),
            json: {op: "set", entity: entityJson(record), field: fieldLabel, value: canonical, previous},
        };
    }

    public addComponent(entityNameOrId: string, typeName: string, givenValues: SceneJsonObject): EditOutcome {
        const record = this.entity(entityNameOrId);
        const schema = this.addableSchema(typeName);
        if (record.components[typeName] !== undefined) throw usageError(`${entityLabel(record)} already has ${typeName}`);
        const values = this.componentValues(schema, givenValues);
        const components = withComponentInRegistryOrder(this.target.registry, record.components, typeName, values);
        this.replace({...record, components});
        this.touched.add(record.id);
        return {
            summary: `added ${typeName} to ${entityLabel(record)}`,
            json: {op: "add-component", entity: entityJson(record), type: typeName, values},
        };
    }

    public removeComponent(entityNameOrId: string, typeName: string): EditOutcome {
        const record = this.entity(entityNameOrId);
        if (typeName === PARENT_COMPONENT_NAME) throw usageError(reparentHint(typeName));
        if (record.components[typeName] === undefined) {
            throw usageError(`${entityLabel(record)} has no ${typeName}${validNamesHint(typeName, Object.keys(record.components))}`);
        }
        this.replace({...record, components: withoutComponent(record.components, typeName)});
        this.touched.add(record.id);
        return {
            summary: `removed ${typeName} from ${entityLabel(record)}`,
            json: {op: "remove-component", entity: entityJson(record), type: typeName},
        };
    }

    public createEntity(name: string, parentNameOrIdOrRoot: string | undefined, siblingIndexOrEnd: number | undefined, givenComponents: SceneJsonObject = {}): EditOutcome {
        const parent = parentNameOrIdOrRoot === undefined ? undefined : this.entity(parentNameOrIdOrRoot);
        const groups = siblingGroupsOf(this.current);
        const id = nextEntityIdOf(this.current);
        let components: {[typeName: string]: SceneFieldValues} = {};
        for (const ctor of COMPONENTS_OF_A_NEW_ENTITY) {
            const schema = this.target.registry.byType(ComponentType.of(ctor));
            if (schema !== undefined) components = withComponentInRegistryOrder(this.target.registry, components, schema.name, this.defaultValues(schema));
        }
        for (const [typeName, fields] of Object.entries(givenComponents)) {
            const schema = this.addableSchema(typeName);
            if (!isSceneJsonObject(fields)) throw usageError(`${typeName} needs its fields as a JSON object, {} for the defaults; got ${jsonText(fields)}`);
            components = withComponentInRegistryOrder(this.target.registry, components, typeName, this.componentValues(schema, fields));
        }
        if (parent !== undefined) components = withComponentInRegistryOrder(this.target.registry, components, PARENT_COMPONENT_NAME, {[PARENT_ENTITY_KEY]: parent.id});
        const record: SceneEntityRecord = {id, name: nameOrUnnamed(name), enabled: true, components};
        const parentKey = parent?.id ?? ROOT;
        groups.set(parentKey, placedInGroup(groups.get(parentKey) ?? [], id, siblingIndexOrEnd));
        this.current = withNextEntityId(withSiblingOrder({...this.current, entities: [...this.current.entities, record]}, groups), id);
        this.touched.add(id);
        const place = parent === undefined ? "at the root" : `under ${entityLabel(parent)}`;
        const given = Object.keys(givenComponents);
        const withGiven = given.length === 0 ? "" : ` with ${given.join(ID_SEPARATOR)}`;
        return {
            summary: `created ${entityLabel(record)} ${place}${withGiven}`,
            json: {op: "create-entity", entity: entityJson(record), ...(given.length === 0 ? {} : {components: given}), parent: parent === undefined ? null : entityJson(parent), siblingIndex: groups.get(parentKey)!.indexOf(id)},
        };
    }

    public destroyEntity(entityNameOrId: string): EditOutcome {
        const record = this.entity(entityNameOrId);
        const doomed = subtreeIdsOf(this.current, record.id);
        const doomedRecords = this.current.entities.filter(entity => doomed.has(entity.id));
        const parentId = parentIdOf(record);
        const cleared: string[] = [];
        const remaining = {...this.current, entities: this.current.entities.filter(entity => !doomed.has(entity.id))};
        const unlinked = withEntityReferencesReplaced(this.target.registry, remaining, reference => {
            if (!doomed.has(reference.id)) return reference.id;
            cleared.push(reference.path);
            return null;
        });
        this.current = withNextEntityId(withSiblingOrder(unlinked, siblingGroupsOf(unlinked)), nextEntityIdOf(this.current));
        if (parentId !== undefined) this.touched.add(parentId);
        const clearedText = cleared.length === 0 ? "" : `; cleared references to them at ${limitedNames(cleared, MAX_ENTITIES_NAMED)}`;
        return {
            summary: `destroyed ${limitedNames(doomedRecords.map(entity => entityLabel(entity)), MAX_ENTITIES_NAMED)}${clearedText}`,
            json: {op: "destroy-entity", destroyed: doomedRecords.map(entityJson), clearedReferences: cleared},
        };
    }

    public reparent(entityNameOrId: string, parentNameOrIdOrRoot: string | undefined, siblingIndexOrEnd: number | undefined): EditOutcome {
        const record = this.entity(entityNameOrId);
        const parent = parentNameOrIdOrRoot === undefined ? undefined : this.entity(parentNameOrIdOrRoot);
        if (parent !== undefined && subtreeIdsOf(this.current, record.id).has(parent.id)) {
            throw usageError(`${entityLabel(parent)} is ${entityLabel(record)} or one of its descendants, so it cannot become its parent`);
        }
        const groups = siblingGroupsOf(this.current);
        const previousKey = this.parentKeyOf(record);
        const parentKey = parent?.id ?? ROOT;
        let moved = record;
        if (previousKey !== parentKey) {
            moved = this.withParent(record, parent);
            groups.set(previousKey, (groups.get(previousKey) ?? []).filter(id => id !== record.id));
        }
        if (previousKey !== parentKey || siblingIndexOrEnd !== undefined) groups.set(parentKey, placedInGroup(groups.get(parentKey) ?? [], record.id, siblingIndexOrEnd));
        this.replace(moved);
        this.current = withSiblingOrder(this.current, groups);
        for (const id of [record.id, previousKey, parentKey]) if (id !== undefined) this.touched.add(id);
        const place = parent === undefined ? "the root" : entityLabel(parent);
        const siblingIndex = groups.get(parentKey)!.indexOf(record.id);
        return {
            summary: `moved ${entityLabel(record)} to ${place} at sibling index ${siblingIndex}`,
            json: {op: "reparent", entity: entityJson(record), parent: parent === undefined ? null : entityJson(parent), siblingIndex},
        };
    }

    public rename(entityNameOrId: string, name: string): EditOutcome {
        const record = this.entity(entityNameOrId);
        const renamed = {...record, name: nameOrUnnamed(name)};
        this.replace(renamed);
        this.touched.add(record.id);
        return {
            summary: `renamed ${entityLabel(record)} to ${entityLabel(renamed)}`,
            json: {op: "rename", entity: entityJson(renamed), previousName: record.name},
        };
    }

    private entity(nameOrId: string): SceneEntityRecord {
        return sceneEntityNamed(this.current, nameOrId, this.target.documentLabel);
    }

    private replace(record: SceneEntityRecord): void {
        this.current = {...this.current, entities: this.current.entities.map(entity => entity.id === record.id ? record : entity)};
    }

    private checker(): FieldValueChecker {
        return new FieldValueChecker({
            registry: this.target.registry,
            projectFolder: this.target.projectFolder,
            entityIds: new Set(this.current.entities.map(record => record.id)),
            entitiesHolder: ENTITIES_OF_THE_FILE,
        });
    }

    private addableSchema(typeName: string): ComponentSchema {
        if (typeName === PARENT_COMPONENT_NAME) throw usageError(reparentHint(typeName));
        const schema = this.target.registry.byName(typeName);
        if (schema === undefined) throw usageError(`the project has no component type "${typeName}"${validNamesHint(typeName, this.componentTypeNames(), SCHEMAS_COMMAND)}`);
        if (schema.persistence === "implied") throw usageError(`${typeName} is added by the engine itself and is not saved`);
        return schema;
    }

    private componentTypeNames(): string[] {
        return this.target.registry.schemas.filter(schema => schema.persistence !== "implied").map(schema => schema.name);
    }

    private fieldsSchemaOf(record: SceneEntityRecord, typeName: string): ComponentSchema {
        const schema = this.target.registry.byName(typeName);
        if (schema === undefined) {
            const names = new Set([...Object.keys(record.components), ...this.componentTypeNames()]);
            throw usageError(`the project has no component type "${typeName}"${validNamesHint(typeName, names, SCHEMAS_COMMAND)}`);
        }
        if (record.components[typeName] === undefined) throw usageError(`${entityLabel(record)} has no ${typeName}; add it with jsengine data add-component`);
        if (schema.persistence !== "fields") throw usageError(`${typeName} saves no fields`);
        return schema;
    }

    private defaultValues(schema: ComponentSchema): SceneFieldValues {
        return schema.persistence === "fields" ? encodedFieldDefaults(this.target.registry, schema) : {};
    }

    private componentValues(schema: ComponentSchema, given: SceneJsonObject): SceneFieldValues {
        const givenKeys = Object.keys(given);
        if (schema.persistence !== "fields") {
            if (givenKeys.length > 0) throw usageError(`${schema.name} saves no fields; drop ${jsonText(given)}`);
            return {};
        }
        const keys = schema.fields.map(field => field.key);
        const unknownKey = givenKeys.find(key => !keys.includes(key));
        if (unknownKey !== undefined) throw usageError(`${schema.name} has no field "${unknownKey}"${validNamesHint(unknownKey, keys)}`);
        const values = this.defaultValues(schema);
        const checker = this.checker();
        for (const field of schema.fields) {
            const json = given[field.key];
            if (json !== undefined) values[field.key] = checker.canonical(field, json, `${schema.name}.${field.key}`);
        }
        const missing = schema.fields.filter(field => isEntityField(field) && !field.nullable && values[field.key] === null).map(field => field.key);
        if (missing.length > 0) throw usageError(`${schema.name} needs ${missing.join(ID_SEPARATOR)} set to an entity id in its fields`);
        return values;
    }

    private inSchemaOrder(schema: ComponentSchema, values: SceneFieldValues): SceneFieldValues {
        const ordered: SceneFieldValues = {};
        for (const field of schema.fields) if (values[field.key] !== undefined) ordered[field.key] = values[field.key];
        for (const [key, value] of Object.entries(values)) if (ordered[key] === undefined) ordered[key] = value;
        return ordered;
    }

    private parentKeyOf(record: SceneEntityRecord): ParentKey {
        const parentId = parentIdOf(record);
        return parentId !== undefined && this.current.entities.some(entity => entity.id === parentId) ? parentId : ROOT;
    }

    private withParent(record: SceneEntityRecord, parent: SceneEntityRecord | undefined): SceneEntityRecord {
        const world = this.transforms.worldMatrixOf(this.current, record.id);
        const local = parent === undefined ? world : LocalToWorld.mul(LocalToWorld.invertAffine(this.transforms.worldMatrixOf(this.current, parent.id)), world);
        const placed = this.transforms.withLocals(record, local);
        const components = parent === undefined
            ? withoutComponent(placed.components, PARENT_COMPONENT_NAME)
            : withComponentInRegistryOrder(this.target.registry, placed.components, PARENT_COMPONENT_NAME, {...placed.components[PARENT_COMPONENT_NAME], [PARENT_ENTITY_KEY]: parent.id});
        return {...placed, components};
    }
}
