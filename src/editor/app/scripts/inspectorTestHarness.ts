import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {
    UI_BUTTON_SYSTEMS, UI_COLOR_FIELD_SYSTEMS, UI_DROPDOWN_SYSTEMS, UI_FOLDOUT_SYSTEMS, UI_INPUT_SYSTEMS, UI_LIST_SYSTEMS, UI_MENU_SYSTEMS, UI_NUMBER_FIELD_SYSTEMS,
    UI_PICKER_SYSTEMS, UI_POPUP_SYSTEMS, UI_SCROLL_LAYOUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UI_TOOLTIP_SYSTEMS, UI_VECTOR_FIELD_SYSTEMS,
} from "@jsengine/engine/ui";
import {UI_TEXT_AREA_SYSTEMS} from "@jsengine/engine/ui/textArea";
import {editorSessionOf} from "../../model/editorSession";
import type {EditorSessionExtras} from "../../model/editorSession";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {FakeInspectedWorld} from "../../model/fakeInspectedWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {loadAppPanel} from "./appPanelLoading";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppBlueprintDetails} from "./blueprintComponents";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppInspectorAddComponentSystem} from "./inspectorAddComponent";
import * as inspectorComponents from "./inspectorComponents";
import {EditorAppInspectorEditSystem} from "./inspectorEdits";
import type {InspectorFieldBinding} from "./inspectorFieldBinding";
import {EditorAppInspectorHeaderSystem} from "./inspectorHeader";
import {EditorAppInspectorMenuSystem} from "./inspectorMenu";
import {EditorAppInspectorSystem} from "./inspectorPanel";
import {EditorAppInspectorPanel} from "./inspectorPanelState";
import {InspectorTestFiles} from "./inspectorTestFiles";
import * as systemsComponents from "./systemsComponents";

const INSPECTOR_SCREEN_WIDTH = 60;
const INSPECTOR_SCREEN_HEIGHT = 40;
const INSPECTOR_PANEL_NAME = "inspectorPanel";
const INSPECTOR_SCHEMAS: readonly SchemaEntry[] = [...Object.values(inspectorComponents), ...Object.values(systemsComponents), EditorAppBlueprintDetails].map(ctor => ({kind: "component", ctor, name: ctor.name, fields: []}));
const PROJECT = {name: "Fixture", startScene: null};
const PROJECT_WORLD_BACKEND = "pixels";
const FIRST_WIDGET = 0;
const NO_EXTRAS: EditorSessionExtras = {};

export class InspectorTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly editorWorld = new FakeInspectedWorld();
    public readonly files = new InspectorTestFiles();
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform) {
        super(new World({platform}));
        const world = this.world;
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SCROLL_LAYOUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_TOOLTIP_SYSTEMS,
            ...UI_MENU_SYSTEMS, ...UI_NUMBER_FIELD_SYSTEMS, ...UI_VECTOR_FIELD_SYSTEMS, ...UI_DROPDOWN_SYSTEMS, ...UI_COLOR_FIELD_SYSTEMS, ...UI_FOLDOUT_SYSTEMS,
            ...UI_LIST_SYSTEMS, ...UI_PICKER_SYSTEMS, ...UI_TEXT_AREA_SYSTEMS, EditorAppInspectorEditSystem, EditorAppInspectorHeaderSystem, EditorAppInspectorSystem, EditorAppInspectorMenuSystem,
            EditorAppInspectorAddComponentSystem]);
        this.named = loadAppPanel(world, {panelName: INSPECTOR_PANEL_NAME, schemas: INSPECTOR_SCHEMAS, screenWidth: INSPECTOR_SCREEN_WIDTH, screenHeight: INSPECTOR_SCREEN_HEIGHT});
        this.project = world.resources.getOrCreate(EditorAppProject);
    }

    public get workspace(): EditorWorkspace {
        const workspace = this.project.workspace;
        if (workspace === undefined) throw new Error("the inspector test world has no workspace; call open() first");
        return workspace;
    }

    public get panel(): EditorAppInspectorPanel {
        return this.world.resources.getOrCreate(EditorAppInspectorPanel);
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the inspector panel has no entity named ${name}`);
        return found;
    }

    public binding(typeName: string, key: string): InspectorFieldBinding {
        const found = this.panel.fields.find(field => field.typeName === typeName && field.key === key);
        if (found === undefined) throw new Error(`the inspector shows no ${typeName}.${key}`);
        return found.binding;
    }

    public widget(typeName: string, key: string, index: number = FIRST_WIDGET): Entity {
        return this.binding(typeName, key).drawer.widgets[index];
    }

    public async open(extras: EditorSessionExtras = NO_EXTRAS): Promise<void> {
        const session = new FakeProjectWorldSession(PROJECT_WORLD_BACKEND);
        session.editorSession = editorSessionOf({client: this.editorWorld.client, events: this.project.workspaceHost.events}, {files: this.files.fileSystem, project: PROJECT}, extras);
        this.project.session = session;
        this.project.worldChanged("started");
        await this.settle();
    }

    public async select(...entities: Entity[]): Promise<void> {
        this.workspace.select(entities);
        await this.settle();
        await this.settle();
    }

    public async refreshFromWorld(): Promise<void> {
        this.workspace.refresh.refreshAll();
        await this.settle();
    }

    public dispose(): void {
        this.project.dispose();
    }
}
