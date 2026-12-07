import type {Entity} from "../../engine/core";
import type {SceneJsonValue} from "../../engine/scene";
import type {EditorAssetTypeDescription, EditorComponentDescription, EditorComponentDetails, EditorEntityDetails, EditorEntitySummary, EditorFieldEdit, EditorRequest, EditorResult, PrefabOverridesResult} from "../editorProtocol";
import {FakeEditorWorld} from "./fakeEditorWorld";

export interface FakeComponent {
    readonly typeName: string;
    readonly fields: Readonly<Record<string, SceneJsonValue>>;
}

const NO_PARENT = null;
const INSPECTABLE = true;

export class FakeInspectedWorld extends FakeEditorWorld {
    public readonly schemas: EditorComponentDescription[] = [];
    public readonly assetTypes: EditorAssetTypeDescription[] = [];
    public readonly prefabs = new Map<Entity, PrefabOverridesResult>();
    public readonly inferredTypes = new Set<string>();
    private readonly components = new Map<Entity, Map<string, Record<string, SceneJsonValue>>>();
    private readonly disabled = new Set<Entity>();

    public addInspected(name: string | null, components: readonly FakeComponent[], parent: Entity | null = NO_PARENT): Entity {
        const entity = this.add(name, parent);
        this.components.set(entity, new Map(components.map(component => [component.typeName, {...component.fields}])));
        return entity;
    }

    public fieldOf(entity: Entity, typeName: string, key: string): SceneJsonValue | undefined {
        return this.components.get(entity)?.get(typeName)?.[key];
    }

    public setFieldOf(entity: Entity, typeName: string, key: string, value: SceneJsonValue): void {
        const fields = this.components.get(entity)?.get(typeName);
        if (fields === undefined) throw new Error(`Entity ${entity} has no ${typeName} in the fake inspected world`);
        fields[key] = value;
    }

    public hasComponentOf(entity: Entity, typeName: string): boolean {
        return this.components.get(entity)?.has(typeName) === true;
    }

    public isEnabled(entity: Entity): boolean {
        return !this.disabled.has(entity);
    }

    protected override answer(request: EditorRequest): EditorResult {
        switch (request.op) {
            case "describeSchemas":
                return {components: this.schemas, resources: []};
            case "describeAssetTypes":
                return {assetTypes: this.assetTypes};
            case "getPrefabOverrides":
                return this.prefabOf(request.entity);
            case "setFields":
                return {values: request.edits.map(edit => this.write(edit))};
            case "setEnabled":
                if (request.enabled) this.disabled.delete(request.entity);
                else this.disabled.add(request.entity);
                return this.detailsOf(request.entity);
            case "removeComponent":
                this.components.get(request.entity)?.delete(request.typeName);
                return this.detailsOf(request.entity);
            case "addComponent":
                this.components.get(request.entity)?.set(request.typeName, {...request.values});
                return this.detailsOf(request.entity);
            default:
                return super.answer(request);
        }
    }

    protected override summaryOf(entity: Entity): EditorEntitySummary {
        const prefabSourcePath = this.prefabs.get(entity)?.sourcePath ?? null;
        return {...super.summaryOf(entity), enabled: this.isEnabled(entity), prefabSourcePath, componentTypeNames: [...this.components.get(entity)?.keys() ?? []]};
    }

    protected override detailsOf(entity: Entity): EditorEntityDetails {
        const components: EditorComponentDetails[] = [...this.components.get(entity) ?? []].map(([typeName, fields]) => ({typeName, inspectable: INSPECTABLE, inferred: this.inferredTypes.has(typeName), fields: {...fields}}));
        return {...this.summaryOf(entity), components};
    }

    private prefabOf(entity: Entity): PrefabOverridesResult {
        const prefab = this.prefabs.get(entity);
        if (prefab === undefined) throw new Error(`Entity ${entity} is not a prefab instance in the fake inspected world`);
        return prefab;
    }

    private write(edit: EditorFieldEdit): SceneJsonValue {
        this.setFieldOf(edit.entity, edit.typeName, edit.key, edit.value);
        return edit.value;
    }
}
