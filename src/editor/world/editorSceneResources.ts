import type {Resource, World} from "../../engine/core";
import {assignFieldValue, DataAssets, dataAssetPathOf, ENGINE_COMPONENT_CATEGORIES} from "../../engine/scene";
import type {ComponentSchemaRegistry, ResourceSchema, SceneDocument} from "../../engine/scene";
import {errorText} from "../../engine/debugging/errorText";

const SCENE_MANAGED_CATEGORY = ENGINE_COMPONENT_CATEGORIES.scene;

function fieldsOf(resource: Resource): Record<string, unknown> {
    return resource as unknown as Record<string, unknown>;
}

function listedTypeNames(document: SceneDocument): Set<string> {
    return new Set(Object.keys(document.resources ?? {}));
}

function isSceneManaged(schema: ResourceSchema): boolean {
    return schema.category === SCENE_MANAGED_CATEGORY;
}

export class EditorSceneResources {
    private readonly startupTypeNames: ReadonlySet<string>;
    private readonly sceneHeldTypeNames = new Set<string>();

    public constructor(private readonly world: World, private readonly registry: ComponentSchemaRegistry) {
        this.startupTypeNames = new Set(registry.resourceSchemas.filter(schema => world.resources.tryGet(schema.ctor) !== undefined).map(schema => schema.name));
    }

    public hold(typeName: string): void {
        const schema = this.registry.resourceByName(typeName);
        if (schema !== undefined && !isSceneManaged(schema)) this.sceneHeldTypeNames.add(schema.name);
    }

    public holdListed(document: SceneDocument): void {
        for (const typeName of listedTypeNames(document)) this.hold(typeName);
    }

    public resetUnlistedForOpenedScene(document: SceneDocument): void {
        for (const schema of this.unlistedHeldSchemas(document)) this.resetToStartup(schema);
    }

    public removeUnlistedForSnapshot(document: SceneDocument): void {
        for (const schema of this.unlistedHeldSchemas(document)) {
            if (this.world.resources.tryGet(schema.ctor) !== undefined) this.world.resources.remove(schema.ctor);
        }
    }

    public removeAbsentFrom(document: SceneDocument): void {
        const listed = listedTypeNames(document);
        for (const schema of this.registry.resourceSchemas) {
            if (listed.has(schema.name) || isSceneManaged(schema)) continue;
            if (this.world.resources.tryGet(schema.ctor) !== undefined) this.world.resources.remove(schema.ctor);
        }
    }

    private unlistedHeldSchemas(document: SceneDocument): ResourceSchema[] {
        const listed = listedTypeNames(document);
        return [...this.sceneHeldTypeNames]
            .filter(typeName => !listed.has(typeName))
            .map(typeName => this.registry.resourceByName(typeName))
            .filter((schema): schema is ResourceSchema => schema !== undefined);
    }

    private resetToStartup(schema: ResourceSchema): void {
        const resource = this.world.resources.tryGet(schema.ctor);
        const dataAssetPath = resource === undefined ? undefined : dataAssetPathOf(resource);
        if (dataAssetPath !== undefined) this.reloadDataAsset(schema, dataAssetPath);
        else if (this.startupTypeNames.has(schema.name)) this.restoreDefaults(schema, resource);
        else if (resource !== undefined) this.world.resources.remove(schema.ctor);
    }

    private restoreDefaults(schema: ResourceSchema, resourceOrUndefined: Resource | undefined): void {
        const defaults = schema.create();
        if (resourceOrUndefined === undefined) {
            this.world.resources.insert(defaults);
            return;
        }
        const values = fieldsOf(defaults);
        for (const field of schema.fields) assignFieldValue(resourceOrUndefined, field, values[field.key]);
    }

    private reloadDataAsset(schema: ResourceSchema, path: string): void {
        try {
            this.world.resources.tryGet(DataAssets)?.reload(path);
        } catch (error) {
            console.warn(`Could not reset ${schema.name} from its data asset ${path}: ${errorText(error)}`);
        }
    }
}
