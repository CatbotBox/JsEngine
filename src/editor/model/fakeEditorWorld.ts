import type {Entity} from "../../engine/core";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";
import type {EditorEntityDetails, EditorEntitySummary, EditorRequest, EditorResult, EditorResultOf, ListEntitiesResult} from "../editorProtocol";
import type {EditorClient} from "./editorClient";
import {asCompleteList} from "./fakeEntityListChanges";

export interface FakeEntity {
    name: string | null;
    parent: Entity | null;
    readonly componentTypeNames: readonly string[];
}

export const FAKE_SCENE_ID = 1;

const FIRST_FAKE_ENTITY = 1;
const NO_PARENT = null;
const NO_TYPE_NAMES: readonly string[] = [];
const EMPTY_SCENE_TEXT = sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: []});

export class FakeEditorWorld {
    public readonly requests: EditorRequest[] = [];
    public readonly client = {request: (request: EditorRequest) => this.request(request), close: () => undefined} as unknown as EditorClient;
    private readonly entities = new Map<Entity, FakeEntity>();
    private readonly lists = new Map<Entity | null, Entity[]>();
    private next = FIRST_FAKE_ENTITY;

    public add(name: string | null, parent: Entity | null = NO_PARENT, componentTypeNames: readonly string[] = NO_TYPE_NAMES): Entity {
        const entity = this.next++ as Entity;
        this.entities.set(entity, {name, parent, componentTypeNames});
        this.listOf(parent).push(entity);
        return entity;
    }

    public nameOf(entity: Entity): string | null | undefined {
        return this.entities.get(entity)?.name;
    }

    public childrenOf(parent: Entity | null): readonly Entity[] {
        return this.listOf(parent);
    }

    public request<R extends EditorRequest>(request: R): Promise<EditorResultOf<R>> {
        this.requests.push(request);
        try {
            return Promise.resolve(this.answer(request) as EditorResultOf<R>);
        } catch (error) {
            return Promise.reject(error);
        }
    }

    private listing(): ListEntitiesResult {
        return {entities: [...this.entities.keys()].map(entity => this.summaryOf(entity)), scenes: [], nextRecordIds: [], activeSceneId: FAKE_SCENE_ID, editedSceneIds: []};
    }

    protected answer(request: EditorRequest): EditorResult {
        switch (request.op) {
            case "listEntities":
                return this.listing();
            case "listEntityChanges":
                return asCompleteList(this.listing());
            case "describeSchemas":
                return {components: [], resources: []};
            case "describeAssetTypes":
                return {assetTypes: []};
            case "setSelection":
            case "setOthersSelection":
                return {entities: request.entities};
            case "setActiveScene":
                return {sceneId: FAKE_SCENE_ID};
            case "saveScene":
                return {sceneText: EMPTY_SCENE_TEXT, sceneId: FAKE_SCENE_ID, report: {skippedComponentTypes: [], danglingEntityRefs: [], unsavedAssets: []}};
            case "readScene":
                return {sceneText: EMPTY_SCENE_TEXT, mode: "edit", tookMs: 0};
            case "getEntity":
                return this.detailsOf(request.entity);
            case "renameEntity":
                this.existing(request.entity).name = request.name;
                return this.detailsOf(request.entity);
            case "setParent":
                this.move(request.entity, request.parent, request.siblingIndex);
                return this.detailsOf(request.entity);
            default:
                throw new Error(`The fake editor world does not answer ${request.op}`);
        }
    }

    private listOf(parent: Entity | null): Entity[] {
        let list = this.lists.get(parent);
        if (list === undefined) this.lists.set(parent, list = []);
        return list;
    }

    protected existing(entity: Entity): FakeEntity {
        const found = this.entities.get(entity);
        if (found === undefined) throw new Error(`Entity ${entity} does not exist in the fake editor world`);
        return found;
    }

    private move(entity: Entity, parent: Entity | null, siblingIndexOrEnd: number | undefined): void {
        const moved = this.existing(entity), from = this.listOf(moved.parent), to = this.listOf(parent);
        from.splice(from.indexOf(entity), 1);
        to.splice(Math.min(siblingIndexOrEnd ?? to.length, to.length), 0, entity);
        moved.parent = parent;
    }

    protected summaryOf(entity: Entity): EditorEntitySummary {
        const {name, parent, componentTypeNames} = this.existing(entity);
        return {entity, recordId: null, name, enabled: true, parent, siblingIndex: this.listOf(parent).indexOf(entity), prefabSourcePath: null, componentTypeNames, sceneId: FAKE_SCENE_ID};
    }

    protected detailsOf(entity: Entity): EditorEntityDetails {
        return {...this.summaryOf(entity), components: []};
    }
}
