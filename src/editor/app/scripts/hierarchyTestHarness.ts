import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UI_BUTTON_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_MENU_SYSTEMS, UI_MODAL_SYSTEMS, UI_POPUP_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOOLTIP_SYSTEMS, UI_TREE_VIEW_SYSTEMS} from "@jsengine/engine/ui";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {editorSessionOf} from "../../model/editorSession";
import type {EditorSessionExtras} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import hierarchyRowPrefab from "../prefabs/hierarchyRow.prefab.json";
import {loadAppPanel} from "./appPanelLoading";
import {EditorAppHierarchy, EditorAppHierarchyCount, EditorAppHierarchyCreate, EditorAppHierarchySearch, EditorAppHierarchyStartBadge} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppHierarchyMenuSystem} from "./hierarchyMenu";
import {EditorAppMenuBarSystem} from "./menuBar";
import {EditorAppHierarchyMoveSystem} from "./hierarchyMoves";
import {EditorAppHierarchySystem} from "./hierarchyPanel";
import {EditorAppHierarchyRenameSystem} from "./hierarchyRenames";
import {EditorAppHierarchySelectionSystem} from "./hierarchySelection";
import {EditorAppTextPromptSystem} from "./textPrompt";
import {EditorAppChoicePromptSystem} from "./choicePrompt";

const HIERARCHY_SCREEN_WIDTH = 60;
const HIERARCHY_SCREEN_HEIGHT = 20;
export const HIERARCHY_SCHEMAS: readonly SchemaEntry[] = [
    {kind: "component", ctor: EditorAppHierarchy, name: "EditorAppHierarchy", fields: []},
    {kind: "component", ctor: EditorAppHierarchySearch, name: "EditorAppHierarchySearch", fields: []},
    {kind: "component", ctor: EditorAppHierarchyCount, name: "EditorAppHierarchyCount", fields: []},
    {kind: "component", ctor: EditorAppHierarchyCreate, name: "EditorAppHierarchyCreate", fields: []},
    {kind: "component", ctor: EditorAppHierarchyStartBadge, name: "EditorAppHierarchyStartBadge", fields: []},
];
export const HIERARCHY_PANEL_NAME = "hierarchyPanel";
export const HIERARCHY_TREE_NAME = "hierarchyTree";
export const HIERARCHY_ROW_PREFAB = {path: "prefabs/hierarchyRow.prefab.json", document: hierarchyRowPrefab};
const PROJECT = {name: "Fixture", startScene: null};
const NO_EXTRAS: EditorSessionExtras = {};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const PROJECT_WORLD_BACKEND = "pixels";
const SETTLE_STEPS = 4;

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

export class HierarchyTestWorld {
    public readonly world: World;
    public readonly project: EditorAppProject;
    public readonly editorWorld = new FakeEditorWorld();
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform) {
        const world = this.world = new World({platform});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_MODAL_SYSTEMS, ...UI_TOOLTIP_SYSTEMS, ...UI_LIST_SYSTEMS,
            ...UI_TREE_VIEW_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_MENU_SYSTEMS, EditorAppHierarchySystem, EditorAppHierarchySelectionSystem, EditorAppHierarchyMoveSystem,
            EditorAppHierarchyRenameSystem, EditorAppHierarchyMenuSystem, EditorAppTextPromptSystem, EditorAppChoicePromptSystem, EditorAppMenuBarSystem]);
        this.named = loadAppPanel(world, {
            panelName: HIERARCHY_PANEL_NAME,
            schemas: HIERARCHY_SCHEMAS,
            list: {name: HIERARCHY_TREE_NAME, rowPrefabPath: HIERARCHY_ROW_PREFAB.path, rowPrefabDocument: HIERARCHY_ROW_PREFAB.document},
            screenWidth: HIERARCHY_SCREEN_WIDTH,
            screenHeight: HIERARCHY_SCREEN_HEIGHT,
        });
        this.project = world.resources.getOrCreate(EditorAppProject);
    }

    public get tree(): Entity {
        return this.entity(HIERARCHY_TREE_NAME);
    }

    public get workspace(): EditorWorkspace {
        const workspace = this.project.workspace;
        if (workspace === undefined) throw new Error("the hierarchy test world has no workspace; call open() first");
        return workspace;
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the hierarchy panel has no entity named ${name}`);
        return found;
    }

    public async open(extras: EditorSessionExtras = NO_EXTRAS): Promise<void> {
        const session = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
        session.editorSession = editorSessionOf({client: this.editorWorld.client, events: this.project.workspaceHost.events}, {files: FILES, project: PROJECT}, extras);
        this.project.session = session;
        this.project.worldChanged("started");
        await this.project.workspaceHost.whenSettled();
        await this.settle();
    }

    public async settle(): Promise<void> {
        for (let step = 0; step < SETTLE_STEPS; step++) {
            await settled();
            this.world.step();
        }
    }

    public dispose(): void {
        this.project.dispose();
    }
}
