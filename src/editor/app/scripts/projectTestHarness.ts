import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UI_BUTTON_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_MENU_SYSTEMS, UI_MODAL_SYSTEMS, UI_POPUP_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOOLTIP_SYSTEMS, UI_TREE_VIEW_SYSTEMS, UiListRow, UiText} from "@jsengine/engine/ui";
import {UI_GRID_SCHEMA_ENTRY, UI_GRID_SYSTEMS} from "@jsengine/engine/ui/grid";
import {editorSessionOf} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import type {ProjectPanel} from "../../model/projectPanel";
import projectItemPrefab from "../prefabs/projectItem.prefab.json";
import {AppUiTestWorld} from "./appUiTestWorld";
import {loadAppPanel} from "./appPanelLoading";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppProjectCellSystem} from "./projectCells";
import {EditorAppProjectCommand, EditorAppProjectEmpty, EditorAppProjectFolders, EditorAppProjectItemPart, EditorAppProjectItems, EditorAppProjectPath, EditorAppProjectSearch} from "./projectComponents";
import {EditorAppProjectDropSystem} from "./projectDropSystem";
import {EditorAppProjectFolderSystem} from "./projectFolders";
import {EditorAppProjectGridSystem} from "./projectGrid";
import {EditorAppProjectHeaderSystem} from "./projectHeader";
import {EditorAppProjectMenuSystem} from "./projectMenu";
import {EditorAppProjectPanelSystem} from "./projectPanelHost";
import {EditorAppTextPromptSystem} from "./textPrompt";

const PROJECT_SCREEN_WIDTH = 100;
const PROJECT_SCREEN_HEIGHT = 30;
const PROJECT_PANEL_NAME = "projectPanel";
const ITEMS_NAME = "projectItems";
const ITEM_PREFAB_PATH = "prefabs/projectItem.prefab.json";
const PROJECT = {name: "Fixture", startScene: "scenes/main.scene.json"};
const ROOT_LABEL = "fixture";
const PROJECT_WORLD_BACKEND = "pixels";
const NOT_NULLABLE = false;
const PROJECT_SCHEMAS: readonly SchemaEntry[] = [
    UI_GRID_SCHEMA_ENTRY,
    {kind: "component", ctor: EditorAppProjectFolders, name: "EditorAppProjectFolders", fields: []},
    {kind: "component", ctor: EditorAppProjectItems, name: "EditorAppProjectItems", fields: []},
    {kind: "component", ctor: EditorAppProjectSearch, name: "EditorAppProjectSearch", fields: []},
    {kind: "component", ctor: EditorAppProjectPath, name: "EditorAppProjectPath", fields: []},
    {kind: "component", ctor: EditorAppProjectEmpty, name: "EditorAppProjectEmpty", fields: []},
    {kind: "component", ctor: EditorAppProjectCommand, name: "EditorAppProjectCommand", fields: [{key: "command", kind: "string", nullable: NOT_NULLABLE}]},
    {kind: "component", ctor: EditorAppProjectItemPart, name: "EditorAppProjectItemPart", fields: [{key: "part", kind: "string", nullable: NOT_NULLABLE}]},
];

export class ProjectTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly files = new MemoryProjectTree(ROOT_LABEL);
    public readonly editorWorld = new FakeEditorWorld();
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform, sharedProjectOrNone?: EditorAppProject) {
        super(new World({platform}));
        const world = this.world;
        if (sharedProjectOrNone !== undefined) world.resources.insert(sharedProjectOrNone);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_MODAL_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_LIST_SYSTEMS,
            ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_MENU_SYSTEMS, ...UI_GRID_SYSTEMS, EditorAppProjectPanelSystem, EditorAppProjectHeaderSystem, EditorAppProjectFolderSystem,
            EditorAppProjectGridSystem, EditorAppProjectCellSystem, EditorAppProjectDropSystem, EditorAppProjectMenuSystem, EditorAppTextPromptSystem, EditorAppChoicePromptSystem]);
        this.named = loadAppPanel(world, {
            panelName: PROJECT_PANEL_NAME,
            schemas: PROJECT_SCHEMAS,
            list: {name: ITEMS_NAME, rowPrefabPath: ITEM_PREFAB_PATH, rowPrefabDocument: projectItemPrefab},
            screenWidth: PROJECT_SCREEN_WIDTH,
            screenHeight: PROJECT_SCREEN_HEIGHT,
        });
        this.project = world.resources.getOrCreate(EditorAppProject);
    }

    public get workspace(): EditorWorkspace {
        const workspace = this.project.workspace;
        if (workspace === undefined) throw new Error("the project test world has no workspace; call open() first");
        return workspace;
    }

    public get panel(): ProjectPanel {
        const panel = this.project.projectPanel;
        if (panel === undefined) throw new Error("the project test world has no Project panel yet");
        return panel;
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the Project panel has no entity named ${name}`);
        return found;
    }

    public cellOf(path: string): Entity {
        const index = this.panel.shownItems().findIndex(item => item.path === path);
        const items = this.entity(ITEMS_NAME);
        let found: Entity | undefined;
        new EntityQuery(this.world, [UiListRow]).stream({read: {row: UiListRow}}, {includeEntity: true}).forEach(({entity, row}) => {
            if (row.list === items && row.index === index && this.world.entityManager.isEnabled(entity)) found = entity;
        });
        if (found === undefined) throw new Error(`no shown cell for ${path}`);
        return found;
    }

    public partTexts(part: string): string[] {
        const texts: string[] = [];
        new EntityQuery(this.world, [EditorAppProjectItemPart, UiText]).stream({read: {part: EditorAppProjectItemPart, text: UiText}}, {includeEntity: true}).forEach(({entity, part: found, text}) => {
            if (found.part === part && this.world.entityManager.isEnabled(entity) && text.text.length > 0) texts.push(text.text);
        });
        return texts.sort();
    }

    public async open(): Promise<void> {
        const session = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
        session.editorSession = editorSessionOf({client: this.editorWorld.client, events: this.project.workspaceHost.events}, {files: this.files, project: PROJECT});
        this.project.session = session;
        this.project.worldChanged("started");
        await this.settle();
        await this.settle();
    }

    public dispose(): void {
        this.project.dispose();
    }
}
