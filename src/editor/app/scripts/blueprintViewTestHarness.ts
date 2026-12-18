import {App, createSystems} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {UI_MODAL_SYSTEMS, UI_TABS_SYSTEMS, UiKeyHandlers, UiLayout} from "@jsengine/engine/ui";
import type {BlueprintCanvasController, BlueprintReportProblem} from "../../model/blueprints";
import {blueprintStateOf} from "../../model/blueprints/blueprintFileAccess";
import {reportFor} from "../../model/blueprints/blueprintTestGraph";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import type {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {appPanelRegistry, loadPanelInto} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintLinesSystem} from "./blueprintCanvasLines";
import {EditorAppBlueprintNodesSystem} from "./blueprintCanvasNodes";
import {EditorAppBlueprintDetails} from "./blueprintComponents";
import {EditorAppBlueprintDetailsSystem} from "./blueprintDetails";
import {EditorAppBlueprintGraphSystem} from "./blueprintGraphSelect";
import {EditorAppBlueprintPaletteSystem} from "./blueprintPalettePicker";
import {EditorAppBlueprintStatusSystem} from "./blueprintStatusLine";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {EditorAppCommandKeys} from "./commandKeys";
import {EditorAppProject} from "./editorAppProject";
import {FIELD_FORM_UI_SYSTEMS, markerSchemas} from "./fieldFormTestHarness";
import * as inspectorComponents from "./inspectorComponents";
import {EditorAppSceneTabsSystem} from "./sceneTabsStrip";
import {SCENE_PANEL_SCHEMAS} from "./sceneViewTestHarness";
import * as systemsComponents from "./systemsComponents";
import {EditorAppToolbarMenuSystem} from "./toolbarMenus";

const PANEL_NAMES = ["scenePanel", "inspectorPanel"];
const SCREEN_WIDTH = 160;
const SCREEN_HEIGHT = 48;
const SCHEMAS: readonly SchemaEntry[] = [...SCENE_PANEL_SCHEMAS, ...markerSchemas([...Object.values(inspectorComponents), ...Object.values(systemsComponents), EditorAppBlueprintDetails])];
const BLUEPRINT_SYSTEMS = [
    EditorAppSceneTabsSystem, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem, EditorAppBlueprintNodesSystem, EditorAppBlueprintLinesSystem,
    EditorAppBlueprintPaletteSystem, EditorAppBlueprintStatusSystem, EditorAppBlueprintDetailsSystem, EditorAppBlueprintGraphSystem, EditorAppChoicePromptSystem, EditorAppToolbarMenuSystem,
];
const NOT_USED = (): Promise<never> => Promise.reject(new Error("not used"));

export class BlueprintViewTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly files = new MemoryProjectTree();
    public problems: readonly BlueprintReportProblem[] = [];
    public worldSession: FakeProjectWorldSession | undefined;
    private readonly named = new Map<string, Entity>();

    public constructor(platform: Platform, backend: RenderBackendKind) {
        super(new App({platform}).createWorld());
        const world = this.world;
        insertRenderBackendMarker(world, backend);
        createSystems(world, [...BLUEPRINT_SYSTEMS, ...FIELD_FORM_UI_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        const registry = appPanelRegistry(world, {schemas: SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT});
        const root = world.entityManager.createEntity("root", [Object.assign(new UiLayout(), {direction: "row"})]);
        for (const panelName of PANEL_NAMES) {
            loadPanelInto(world, registry, panelName, this.named);
            world.entityManager.addComponent(this.entity(panelName), new Parent(root));
        }
        const project = this.project = world.resources.getOrCreate(EditorAppProject);
        project.ui.bind(world);
        world.resources.getOrCreate(UiKeyHandlers).addAfterTextField(new EditorAppCommandKeys(world, project.commands, () => project.workspace));
    }

    public get canvas(): BlueprintCanvasController {
        return this.project.blueprints.canvas()!;
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the panels have no entity named ${name}`);
        return found;
    }

    public async open(path: string, text: string): Promise<void> {
        await this.files.write(path, text);
        const session = this.worldSession = openFakeWorkspace(this.project, new FakeEditorWorld().client, this.files);
        session.services = {
            path: "/fixture", name: "Fixture", buildUnavailableReason: undefined, generate: NOT_USED, targetReport: NOT_USED, packageProject: NOT_USED, editorSettings: NOT_USED, updateEditorSettings: NOT_USED,
            blueprintReport: request => Promise.resolve({...reportFor(blueprintStateOf(request.text, request.path)), problems: this.problems}),
        };
        await this.settle();
        this.project.blueprints.open(path);
        await this.settled();
    }

    public async settled(): Promise<void> {
        await this.settle();
        await this.project.blueprints.active?.whenSettled();
        await this.settle();
    }

    public dispose(): void {
        this.project.dispose();
    }
}
