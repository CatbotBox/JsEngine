import type {SceneJsonObject, SceneJsonValue} from "../../engine/scene";
import type {EditorRequest, EditorResourceDescription, EditorResourceDetails, EditorResult} from "../editorProtocol";
import {FakeInspectedWorld} from "./fakeInspectedWorld";

interface FakeResource {
    readonly dataAssetPath: string | null;
    readonly fields: Record<string, SceneJsonValue>;
}

const PLACED_IN_SCENE = null;

export class FakeSettingsWorld extends FakeInspectedWorld {
    public readonly resourceSchemas: EditorResourceDescription[] = [];
    public readonly defaults = new Map<string, SceneJsonObject>();
    private readonly resources = new Map<string, FakeResource>();

    public addResource(typeName: string, fields: SceneJsonObject, dataAssetPath: string | null = PLACED_IN_SCENE): void {
        this.resources.set(typeName, {dataAssetPath, fields: {...fields}});
    }

    public resourceField(typeName: string, key: string): SceneJsonValue | undefined {
        return this.resources.get(typeName)?.fields[key];
    }

    public holdsResource(typeName: string): boolean {
        return this.resources.has(typeName);
    }

    protected override answer(request: EditorRequest): EditorResult {
        switch (request.op) {
            case "describeSchemas":
                return {components: this.schemas, resources: this.resourceSchemas};
            case "listSettings":
                return {resources: [...this.resources].map(([typeName, resource]) => ({typeName, dataAssetPath: resource.dataAssetPath}))};
            case "getResource":
                return this.resourceDetailsOf(request.typeName);
            case "setResourceField":
                this.existingResource(request.typeName).fields[request.key] = request.value;
                return {value: request.value};
            case "addResource":
                this.addResource(request.typeName, {...this.defaults.get(request.typeName), ...request.fields});
                return this.resourceDetailsOf(request.typeName);
            case "removeResource": {
                const removed = this.resourceDetailsOf(request.typeName);
                this.resources.delete(request.typeName);
                return removed;
            }
            case "defaultResourceFields":
                return {fields: this.defaults.get(request.typeName) ?? {}};
            case "reloadDataAsset":
                return {reloaded: false};
            default:
                return super.answer(request);
        }
    }

    private existingResource(typeName: string): FakeResource {
        const resource = this.resources.get(typeName);
        if (resource === undefined) throw new Error(`The world holds no ${typeName} resource`);
        return resource;
    }

    private resourceDetailsOf(typeName: string): EditorResourceDetails {
        const resource = this.existingResource(typeName);
        return {typeName, dataAssetPath: resource.dataAssetPath, fields: {...resource.fields}};
    }
}
