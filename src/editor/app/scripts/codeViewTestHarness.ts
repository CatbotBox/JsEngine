import {App, createSystems} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS} from "@jsengine/engine/input";
import type {Key, Modifiers} from "@jsengine/engine/input";
import type {Platform} from "@jsengine/engine/platform";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {UI_MODAL_SYSTEMS, UI_TABS_SYSTEMS, UiKeyHandlers, UiLayout} from "@jsengine/engine/ui";
import {UI_CODE_AREA_SYSTEMS} from "@jsengine/engine/ui/codeArea";
import {FakeInspectedWorld} from "../../model/fakeInspectedWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {appPanelRegistry, loadPanelInto} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {CODE_VIEW_COMPONENTS, EditorAppCodeFindAction} from "./codeComponents";
import {EditorAppCodeTabsSystem} from "./codeTabs";
import {EditorAppCodeViewSystem} from "./codeView";
import {EditorAppCommandKeys} from "./commandKeys";
import {EditorAppProject} from "./editorAppProject";
import {FIELD_FORM_UI_SYSTEMS} from "./fieldFormTestHarness";
import {SCENE_PANEL_SCHEMAS} from "./sceneViewTestHarness";

const SCREEN_WIDTH = 120, SCREEN_HEIGHT = 40;
const SCHEMAS: readonly SchemaEntry[] = [
    ...SCENE_PANEL_SCHEMAS,
    ...CODE_VIEW_COMPONENTS.map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []})),
    {kind: "component", ctor: EditorAppCodeFindAction, name: EditorAppCodeFindAction.name, fields: [{key: "action", kind: "string", nullable: false}]},
];

export class CodeViewTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly files = new MemoryProjectTree();
    public readonly area: Entity;

    public constructor(platform: Platform, backend: RenderBackendKind) {
        super(new App({platform}).createWorld());
        const {world} = this, named = new Map<string, Entity>();
        insertRenderBackendMarker(world, backend);
        createSystems(world, [EditorAppCodeTabsSystem, EditorAppCodeViewSystem, EditorAppChoicePromptSystem, ...FIELD_FORM_UI_SYSTEMS, ...UI_CODE_AREA_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        loadPanelInto(world, appPanelRegistry(world, {schemas: SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT}), "codePanel", named);
        world.entityManager.addComponent(named.get("codePanel")!, new Parent(world.entityManager.createEntity("root", [new UiLayout()])));
        this.area = named.get("codeText")!;
        this.project = world.resources.getOrCreate(EditorAppProject);
        this.project.ui.bind(world);
        world.resources.getOrCreate(UiKeyHandlers).addAfterTextField(new EditorAppCommandKeys(world, this.project.commands, () => this.project.workspace));
        openFakeWorkspace(this.project, new FakeInspectedWorld().client, this.files);
    }

    public async open(path: string, text: string): Promise<void> {
        this.files.put(path, text);
        await this.settle();
        this.project.code.open(path);
        await this.settled();
    }

    public async settled(): Promise<void> {
        await this.settle();
        await this.project.code.documents?.whenSettled();
        await this.settle();
    }

    public async type(text: string): Promise<void> {
        await this.frame({type: "text", text});
    }

    public async tap(key: Key, modifiers: Partial<Modifiers> = {}): Promise<void> {
        await this.frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS, ...modifiers});
        await this.settled();
    }
}
