import type {Component, ComponentCtor} from "../core";
import {ComponentType} from "../core/componentType";
import {Parent} from "../translation/parent";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {hasEntityFields} from "./fieldSchema";
import type {ComponentSchema} from "./fieldSchema";
import {authoredOrDefaultJson} from "./fieldDefaults";
import {decodeFieldValue} from "./fieldValueCodec";
import type {FieldDecodeContext} from "./fieldValueCodec";
import type {PrefabAsset} from "./prefabAsset";
import {compileComponentSpawnPlan} from "./prefabSpawnPlan";
import type {AuthoredField, ComponentSpawnPlan, PrefabFieldScope} from "./prefabSpawnPlan";
import {PrefabTemplate} from "./prefabTemplate";
import type {EntitySpawnPlan, PrefabChildOrder} from "./prefabTemplate";
import type {SceneAssetLoader} from "./sceneAssets";
import {isSceneJsonObject} from "./sceneDocument";
import type {SceneDocument, SceneEntityRecord, SceneFieldValues} from "./sceneDocument";
import {withoutSceneMembership} from "./sceneInstance";
import {withoutDetachedParents} from "./sceneDeserialization";
import {PARENT_COMPONENT_NAME, PARENT_ENTITY_KEY} from "./sceneDocumentPaths";
import {bySiblingOrder} from "./sceneLoadHierarchy";
import type {UnknownComponentTypePolicy} from "./sceneLoadPlan";
import {DEFAULT_SCHEMA_CHANGE_POLICY} from "./schemaChanges";
import type {SchemaChangePolicy} from "./schemaChanges";
import {unregisteredTypeMessage} from "./unregisteredType";

export interface PrefabSpawnerSettings {
    readonly unknownComponentTypes?: UnknownComponentTypePolicy;
    readonly schemaChanges?: SchemaChangePolicy;
}

const DEFAULT_UNKNOWN_COMPONENT_TYPE_POLICY: UnknownComponentTypePolicy = "throw";
const SINGLE_ROOT = 1;
const PREFAB_SOURCE_PATH_KEY = "prefabSourcePath";

function ignore(): void {
}

function receivesPrefabSourcePath(ctor: ComponentCtor<Component>): boolean {
    return (ctor as {readonly receivesPrefabSourcePath?: unknown}).receivesPrefabSourcePath === true;
}

export class PrefabCompiler implements PrefabFieldScope {
    public readonly context: FieldDecodeContext;
    private readonly unknownComponentTypes: UnknownComponentTypePolicy;
    private readonly reportsSchemaChanges: boolean;
    private readonly droppedKeys: string[] = [];
    private readonly indexBySceneId = new Map<number, number>();

    public constructor(private readonly registry: ComponentSchemaRegistry, assets: SceneAssetLoader, private readonly prefab: PrefabAsset, settings: PrefabSpawnerSettings) {
        this.unknownComponentTypes = settings.unknownComponentTypes ?? DEFAULT_UNKNOWN_COMPONENT_TYPE_POLICY;
        this.reportsSchemaChanges = (settings.schemaChanges ?? DEFAULT_SCHEMA_CHANGE_POLICY) === "report";
        this.context = {
            entityOf: () => undefined,
            reportDanglingEntity: ignore,
            assets,
            inlineSpriteImages: new Map<string, SpriteImage>(),
            fieldTypes: registry,
        };
    }

    public entityIndexOf(sceneId: number): number | undefined {
        return this.indexBySceneId.get(sceneId);
    }

    public compile(): PrefabTemplate {
        const document = withoutDetachedParents(this.registry, withoutSceneMembership(this.prefab.document));
        const rootIndices = this.rootIndicesOf(document);
        if (rootIndices.length !== SINGLE_ROOT) {
            throw new Error(`Prefab "${this.prefab.sourcePath}" needs exactly one root entity; it has ${rootIndices.length}`);
        }
        document.entities.forEach((record, index) => this.indexBySceneId.set(record.id, index));
        const rootIndex = rootIndices[0];
        const entities = document.entities.map((record, index) => this.entitySpawnPlan(record, index, index === rootIndex));
        if (this.droppedKeys.length > 0) console.warn(`Prefab "${this.prefab.sourcePath}": left out fields its schemas no longer have: ${this.droppedKeys.join(", ")}`);
        return new PrefabTemplate(this.prefab.sourcePath, entities, rootIndex, this.childOrdersOf(document));
    }

    private get parentComponentName(): string {
        return this.registry.byType(ComponentType.of(Parent))?.name ?? PARENT_COMPONENT_NAME;
    }

    private childOrdersOf(document: SceneDocument): PrefabChildOrder[] {
        const parentName = this.parentComponentName;
        const childIndicesByParent = new Map<number, number[]>();
        document.entities.forEach((record, index) => {
            const link = record.components[parentName];
            const target = isSceneJsonObject(link) ? link[PARENT_ENTITY_KEY] : undefined;
            const parentIndex = typeof target === "number" ? this.indexBySceneId.get(target) : undefined;
            if (parentIndex === undefined) return;
            let childIndices = childIndicesByParent.get(parentIndex);
            if (childIndices === undefined) childIndicesByParent.set(parentIndex, childIndices = []);
            childIndices.push(index);
        });
        const order = bySiblingOrder(document);
        return [...childIndicesByParent].map(([parentIndex, childIndices]) => ({parentIndex, childIndices: childIndices.sort(order)}));
    }

    private rootIndicesOf(document: SceneDocument): number[] {
        const parentName = this.parentComponentName;
        const roots: number[] = [];
        document.entities.forEach((record, index) => {
            if (record.components[parentName] === undefined) roots.push(index);
        });
        return roots;
    }

    private label(index: number, componentName: string): string {
        return `Prefab "${this.prefab.sourcePath}" entities[${index}].components.${componentName}`;
    }

    private entitySpawnPlan(record: SceneEntityRecord, index: number, isRoot: boolean): EntitySpawnPlan {
        const valueComponents: ComponentSpawnPlan[] = [];
        const referringComponents: ComponentSpawnPlan[] = [];
        for (const componentName of Object.keys(record.components)) {
            const schema = this.registry.byName(componentName);
            if (schema === undefined) {
                if (this.unknownComponentTypes === "skip" || this.registry.isOtherBackendTypeName(componentName)) continue;
                throw new Error(`${this.label(index, componentName)}: ${unregisteredTypeMessage("component", componentName)}`);
            }
            if (schema.persistence === "implied") continue;
            const compiled = compileComponentSpawnPlan(schema, this.authoredFields(schema, record.components[componentName], this.label(index, componentName)), this);
            const plan = isRoot && receivesPrefabSourcePath(schema.ctor) ? compiled.withPropertyValue(PREFAB_SOURCE_PATH_KEY, this.prefab.sourcePath) : compiled;
            if (hasEntityFields(schema)) referringComponents.push(plan);
            else valueComponents.push(plan);
        }
        return {name: record.name ?? undefined, enabled: record.enabled, valueComponents, referringComponents};
    }

    private authoredFields(schema: ComponentSchema, json: SceneFieldValues, label: string): AuthoredField[] {
        const unknownKeys = Object.keys(json).filter(key => !schema.fields.some(field => field.key === key));
        if (unknownKeys.length > 0 && !this.reportsSchemaChanges) {
            throw new Error(`${label}: ${schema.name} has no field${unknownKeys.length === 1 ? "" : "s"} ${unknownKeys.map(key => JSON.stringify(key)).join(", ")}`);
        }
        for (const key of unknownKeys) this.droppedKeys.push(`${schema.name}.${key}`);
        const authored: AuthoredField[] = [];
        for (const field of schema.fields) {
            const fieldJson = authoredOrDefaultJson(field, json[field.key]);
            if (fieldJson === undefined) continue;
            const path = `${label}.${field.key}`;
            authored.push({field, json: fieldJson, decoded: decodeFieldValue(field, fieldJson, this.context, path), path});
        }
        return authored;
    }
}
