import type {AssetPreloadPolicy} from "./assetPreloadPolicy";
import type {ComponentSchemaRegistry} from "./componentSchemaRegistry";
import {isBuiltInAssetPath} from "./builtInAssets";
import {authoredOrDefaultJson} from "./fieldDefaults";
import type {AssetFieldType, FieldKind, FieldSchema, FieldType} from "./fieldSchema";
import type {SceneAssetKind} from "./sceneAssets";
import {isSceneJsonObject} from "./sceneDocument";
import type {SceneDocument, SceneFieldValues, SceneJsonValue} from "./sceneDocument";

export const LOAD_ON_DEMAND_FIELD_KEY = "loadOnDemand";

type AssetPreloadPolicyName = keyof typeof AssetPreloadPolicy;
type AbsentFieldReading = "defaulted" | "skipped";

const BOOLEAN_FIELD_KIND = "boolean";
const ENUM_FIELD_KIND = "enum";
const LOADED_UP_FRONT = false;
const ALWAYS_PRELOAD_POLICY_NAME: AssetPreloadPolicyName = "Always";
const NEVER_PRELOAD_POLICY_NAME: AssetPreloadPolicyName = "Never";
const PRELOADED = true;
const NOT_PRELOADED = false;
const ABSENT_FIELDS_DEFAULTED: AbsentFieldReading = "defaulted";
const ABSENT_FIELDS_SKIPPED: AbsentFieldReading = "skipped";
export const PRELOAD_FROM_ASSET_TYPE: boolean | undefined = undefined;

export interface SceneAssetReference {
    readonly kind: SceneAssetKind;
    readonly path: string;
    readonly loadOnDemand?: boolean;
    readonly preload?: boolean;
}

function cacheKey(kind: SceneAssetKind, path: string): string {
    return `${kind}:${path}`;
}

function declaresField(fields: readonly FieldSchema[], key: string, kind: FieldKind): boolean {
    return fields.some(field => field.key === key && field.kind === kind);
}

function marksLoadOnDemand(fields: readonly FieldSchema[], values: SceneFieldValues): boolean {
    return values[LOAD_ON_DEMAND_FIELD_KEY] === true && declaresField(fields, LOAD_ON_DEMAND_FIELD_KEY, BOOLEAN_FIELD_KIND);
}

function preloadChosenBy({preloadField}: AssetFieldType, siblingFields: readonly FieldSchema[], siblings: SceneFieldValues): boolean | undefined {
    if (preloadField === undefined || !declaresField(siblingFields, preloadField, ENUM_FIELD_KIND)) return PRELOAD_FROM_ASSET_TYPE;
    const policy = siblings[preloadField];
    if (policy === ALWAYS_PRELOAD_POLICY_NAME) return PRELOADED;
    return policy === NEVER_PRELOAD_POLICY_NAME ? NOT_PRELOADED : PRELOAD_FROM_ASSET_TYPE;
}

function mergedPreload(known: boolean | undefined, added: boolean | undefined): boolean | undefined {
    if (known === PRELOADED || added === PRELOADED) return PRELOADED;
    return known === PRELOAD_FROM_ASSET_TYPE || added === PRELOAD_FROM_ASSET_TYPE ? PRELOAD_FROM_ASSET_TYPE : NOT_PRELOADED;
}

function assetReference(kind: SceneAssetKind, path: string, loadOnDemand: boolean, preload: boolean | undefined): SceneAssetReference {
    return {kind, path, ...(loadOnDemand ? {loadOnDemand} : {}), ...(preload === PRELOAD_FROM_ASSET_TYPE ? {} : {preload})};
}

class AssetReferenceCollector {
    private readonly byKey = new Map<string, SceneAssetReference>();

    public get references(): SceneAssetReference[] {
        return [...this.byKey.values()];
    }

    public collectFields(
        fields: readonly FieldSchema[],
        values: SceneFieldValues,
        loadOnDemand: boolean = LOADED_UP_FRONT,
        absentFields: AbsentFieldReading = ABSENT_FIELDS_DEFAULTED,
    ): void {
        const fieldsLoadOnDemand = loadOnDemand || marksLoadOnDemand(fields, values);
        for (const field of fields) {
            const json = absentFields === ABSENT_FIELDS_DEFAULTED ? authoredOrDefaultJson(field, values[field.key]) : values[field.key];
            this.collect(field, json, fieldsLoadOnDemand, fields, values);
        }
    }

    private collect(type: FieldType, json: SceneJsonValue | undefined, loadOnDemand: boolean, siblingFields: readonly FieldSchema[], siblings: SceneFieldValues): void {
        if (json === undefined || json === null) return;
        switch (type.kind) {
            case "asset":
                if (isSceneJsonObject(json) && typeof json.path === "string") this.add(type.assetType, json.path, loadOnDemand, preloadChosenBy(type, siblingFields, siblings));
                return;
            case "list":
                if (Array.isArray(json)) for (const element of json) this.collect(type.element, element, loadOnDemand, siblingFields, siblings);
                return;
            case "struct":
                if (isSceneJsonObject(json)) this.collectFields(type.fields, json, loadOnDemand);
                return;
            default:
                return;
        }
    }

    private add(kind: SceneAssetKind, path: string, loadOnDemand: boolean, preload: boolean | undefined): void {
        if (isBuiltInAssetPath(path)) return;
        const key = cacheKey(kind, path);
        const known = this.byKey.get(key);
        if (known === undefined) {
            this.byKey.set(key, assetReference(kind, path, loadOnDemand, preload));
            return;
        }
        const knownOnDemand = known.loadOnDemand === true;
        const onDemand = knownOnDemand && loadOnDemand, merged = mergedPreload(known.preload, preload);
        if (onDemand === knownOnDemand && merged === known.preload) return;
        this.byKey.set(key, assetReference(kind, path, onDemand, merged));
    }
}

export function assetReferencesOfFields(fields: readonly FieldSchema[], values: SceneFieldValues): SceneAssetReference[] {
    const collector = new AssetReferenceCollector();
    collector.collectFields(fields, values);
    return collector.references;
}

export function assetReferencesOfEditedFields(fields: readonly FieldSchema[], editedValues: SceneFieldValues): SceneAssetReference[] {
    const collector = new AssetReferenceCollector();
    collector.collectFields(fields, editedValues, LOADED_UP_FRONT, ABSENT_FIELDS_SKIPPED);
    return collector.references;
}

export function sceneAssetPaths(document: SceneDocument, registry: ComponentSchemaRegistry): SceneAssetReference[] {
    const collector = new AssetReferenceCollector();
    for (const record of document.entities) {
        for (const componentName of Object.keys(record.components)) {
            const schema = registry.byName(componentName);
            if (schema !== undefined) collector.collectFields(schema.fields, record.components[componentName]);
        }
    }
    const resources = document.resources ?? {};
    for (const resourceName of Object.keys(resources)) {
        const schema = registry.resourceByName(resourceName);
        if (schema !== undefined) collector.collectFields(schema.fields, resources[resourceName]);
    }
    return collector.references;
}
