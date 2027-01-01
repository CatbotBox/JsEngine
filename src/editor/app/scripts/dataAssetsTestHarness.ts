import {EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import {parseSceneDocument, PrefabAsset} from "@jsengine/engine/scene";
import type {SceneJsonObject, SchemaEntry} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {UI_MODAL_SYSTEMS, UiList, UiListRow, UiText} from "@jsengine/engine/ui";
import {dataAssetText} from "../../model/dataAssetDrafts";
import type {DataAssetDraft} from "../../model/dataAssetDrafts";
import type {EditorSessionExtras} from "../../model/editorSession";
import {FakeSettingsWorld} from "../../model/fakeSettingsWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import dataAssetRowPrefab from "../prefabs/dataAssetRow.prefab.json";
import {openFakeWorkspace} from "./appTestWorkspace";
import {EditorAppPanel} from "./components";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {EditorAppDataAssetRowFillSystem} from "./dataAssetRowFill";
import {EditorAppDataAssetRowPart, EditorAppDataAssetsAction, EditorAppDataAssetsDetails, EditorAppDataAssetsList, EditorAppDataAssetsNote} from "./dataAssetsComponents";
import {EditorAppDataAssetsSystem} from "./dataAssetsPanel";
import {EditorAppDataAssetsPanel} from "./dataAssetsPanelState";
import type {EditorAppProject} from "./editorAppProject";
import {FieldFormTestWorld, markerSchemas} from "./fieldFormTestHarness";
import {EditorAppSchemaFieldPromptSystem} from "./schemaFieldPrompt";
import {EditorAppSchemaSectionSystem} from "./schemaSectionSystem";
import {EditorAppTextPromptSystem} from "./textPrompt";

export const TUNING = "Tuning";
export const TUNING_PATH = "assets/tuning.asset.json";
export const SPEED = "speed";

const ROW_PREFAB_PATH = "prefabs/dataAssetRow.prefab.json";
const LIST_NAME = "assetsList";
const PANEL_NAME = "assetsPanel";
const ASSETS_PANEL = "assets";
const NAME_PART = "name";
const SCREEN_WIDTH = 100;
const SCREEN_HEIGHT = 30;
const DATA_ASSETS_SCHEMAS: readonly SchemaEntry[] = [
    ...markerSchemas([EditorAppDataAssetsNote, EditorAppDataAssetsList, EditorAppDataAssetsDetails]),
    {kind: "component", ctor: EditorAppDataAssetsAction, name: EditorAppDataAssetsAction.name, fields: [{key: "action", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppDataAssetRowPart, name: EditorAppDataAssetRowPart.name, fields: [{key: "part", kind: "string", nullable: false}]},
];

export type TestAssetHeader = Pick<DataAssetDraft, "type" | "types" | "schema">;

interface ShownRow {
    readonly index: number;
    readonly name: string;
    readonly row: Entity;
}

export class DataAssetsPanelWorld extends FieldFormTestWorld {
    public constructor(platform: Platform, sharedProjectOrNone?: EditorAppProject) {
        super(platform, {
            panelName: PANEL_NAME,
            schemas: DATA_ASSETS_SCHEMAS,
            systems: [...UI_MODAL_SYSTEMS, EditorAppDataAssetsSystem, EditorAppDataAssetRowFillSystem, EditorAppSchemaSectionSystem, EditorAppSchemaFieldPromptSystem, EditorAppTextPromptSystem, EditorAppChoicePromptSystem],
            screenWidth: SCREEN_WIDTH,
            screenHeight: SCREEN_HEIGHT,
        }, sharedProjectOrNone);
        this.component(this.list, UiList).rowPrefab = new PrefabAsset(ROW_PREFAB_PATH, parseSceneDocument(dataAssetRowPrefab));
        this.world.entityManager.addComponent(this.entity(PANEL_NAME), Object.assign(new EditorAppPanel(), {panel: ASSETS_PANEL}));
    }

    public get list(): Entity {
        return this.entity(LIST_NAME);
    }

    public get state(): EditorAppDataAssetsPanel {
        return this.world.resources.getOrCreate(EditorAppDataAssetsPanel);
    }

    public rowNames(): string[] {
        return this.shownRows().map(row => row.name);
    }

    public rowOf(name: string): Entity | undefined {
        return this.shownRows().find(row => row.name === name)?.row;
    }

    private shownRows(): ShownRow[] {
        const entityManager = this.world.entityManager;
        const rows: ShownRow[] = [];
        new EntityQuery(this.world, [EditorAppDataAssetRowPart, UiText, Parent]).stream({read: {part: EditorAppDataAssetRowPart, text: UiText, parent: Parent}}).forEach(({part, text, parent}) => {
            const row = entityManager.getComponent<UiListRow>(parent.entity, UiListRow);
            if (part.part === NAME_PART && row !== undefined && entityManager.isEnabled(parent.entity) && row.index < this.state.lines.length) rows.push({index: row.index, name: text.text, row: parent.entity});
        });
        return rows.sort((a, b) => a.index - b.index);
    }
}

export class DataAssetsTestWorld extends DataAssetsPanelWorld {
    public readonly editorWorld = new FakeSettingsWorld();
    public readonly files = new MemoryProjectTree();

    public constructor(platform: Platform) {
        super(platform);
        this.editorWorld.resourceSchemas.push({typeName: TUNING, fields: [{key: SPEED, kind: "number", nullable: false}]});
        this.editorWorld.defaults.set(TUNING, {[SPEED]: 1});
    }

    public async open(header: TestAssetHeader = {type: TUNING}, fields: SceneJsonObject = {[SPEED]: 2}, extras: EditorSessionExtras = {}): Promise<void> {
        await this.files.write(TUNING_PATH, dataAssetText(header, fields));
        openFakeWorkspace(this.project, this.editorWorld.client, this.files, extras);
        await this.settle();
        await this.settle();
    }
}
