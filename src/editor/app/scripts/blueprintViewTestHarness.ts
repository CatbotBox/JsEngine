import {App, createSystems, EntityQuery} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Key, Modifiers} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {Platform} from "@jsengine/engine/platform";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import {parseSceneDocument, PrefabAsset} from "@jsengine/engine/scene";
import type {ComponentSchemaRegistry, SchemaEntry} from "@jsengine/engine/scene";
import {Children, Parent} from "@jsengine/engine/translation";
import {UI_MODAL_SYSTEMS, UI_TABS_SYSTEMS, UI_TREE_VIEW_SYSTEMS, UiFoldout, UiKeyHandlers, UiLayout, UiList, UiRect} from "@jsengine/engine/ui";
import type {BlueprintCanvasController, BlueprintPaletteEntry, BlueprintPoint, BlueprintReportNode, BlueprintReportPinDirection, BlueprintReportProblem} from "../../model/blueprints";
import type {BlueprintReplayNote} from "../../project/blueprintReportApi";
import {blueprintStateOf} from "../../model/blueprints/blueprintFileAccess";
import {reportFor, TEST_PALETTE} from "../../model/blueprints/blueprintTestGraph";
import {FakeInspectedWorld} from "../../model/fakeInspectedWorld";
import type {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {appPanelRegistry, loadPanelInto} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppBlueprintInputSystem} from "./blueprintCanvasInput";
import {EditorAppBlueprintLinesSystem} from "./blueprintCanvasLines";
import {EditorAppBlueprintNodesSystem} from "./blueprintCanvasNodes";
import {EditorAppBlueprintDetails, EditorAppBlueprintLiteral} from "./blueprintComponents";
import {EditorAppBlueprintDetailsSystem} from "./blueprintDetails";
import {EditorAppBlueprintGraphSystem} from "./blueprintGraphSelect";
import {EditorAppBlueprintLiteralSystem} from "./blueprintLiteralEditor";
import {EditorAppBlueprintLiteralPickSystem} from "./blueprintLiteralPicker";
import {nodeBoxesOf, pinEndAnchor} from "./blueprintNodeBoxes";
import type {BlueprintNodeBoxes} from "./blueprintNodeBoxes";
import {EditorAppBlueprintPaletteSystem} from "./blueprintPalettePicker";
import {EditorAppBlueprintStatusSystem} from "./blueprintStatusLine";
import {EditorAppBlueprintTabsSystem} from "./blueprintTabs";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {EditorAppChoicePromptSystem} from "./choicePrompt";
import {EditorAppCommandKeys} from "./commandKeys";
import {EditorAppProject} from "./editorAppProject";
import {FIELD_FORM_UI_SYSTEMS, markerSchemas} from "./fieldFormTestHarness";
import {EditorAppFieldForms} from "./fieldForms";
import {EditorAppHierarchySystem} from "./hierarchyPanel";
import {EditorAppHierarchySelectionSystem} from "./hierarchySelection";
import {HIERARCHY_PANEL_NAME, HIERARCHY_ROW_PREFAB, HIERARCHY_SCHEMAS, HIERARCHY_TREE_NAME} from "./hierarchyTestHarness";
import * as inspectorComponents from "./inspectorComponents";
import {EditorAppSceneTabsSystem} from "./sceneTabsStrip";
import {SCENE_PANEL_SCHEMAS} from "./sceneViewTestHarness";
import {EditorAppSystemInspectorSystem} from "./systemInspector";
import * as systemsComponents from "./systemsComponents";
import {EditorAppToolbarMenuSystem} from "./toolbarMenus";

const PANEL_NAMES = ["scenePanel", "blueprintPanel", "inspectorPanel"];
const SCREEN_WIDTH = 240;
const SCREEN_HEIGHT = 48;
const SCHEMAS: readonly SchemaEntry[] = [...SCENE_PANEL_SCHEMAS, ...HIERARCHY_SCHEMAS, ...markerSchemas([...Object.values(inspectorComponents), ...Object.values(systemsComponents), EditorAppBlueprintDetails])];
const BLUEPRINT_SYSTEMS = [
    EditorAppSceneTabsSystem, EditorAppBlueprintTabsSystem, EditorAppBlueprintViewSystem, EditorAppBlueprintInputSystem, EditorAppBlueprintNodesSystem, EditorAppBlueprintLinesSystem, EditorAppBlueprintLiteralSystem,
    EditorAppBlueprintLiteralPickSystem, EditorAppBlueprintPaletteSystem, EditorAppBlueprintStatusSystem, EditorAppBlueprintDetailsSystem, EditorAppBlueprintGraphSystem, EditorAppChoicePromptSystem, EditorAppToolbarMenuSystem, EditorAppSystemInspectorSystem,
];
const HIERARCHY_SYSTEMS = [...UI_TREE_VIEW_SYSTEMS, EditorAppHierarchySystem, EditorAppHierarchySelectionSystem];
const DETAILS_ROOT_NAME = "blueprintDetails.root";
const DRAG_STEPS = 4;
const FIRST_WIDGET = 0;
const NO_ENTITIES: readonly Entity[] = [];
const NOT_USED = (): Promise<never> => Promise.reject(new Error("not used"));

export class BlueprintViewTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly files = new MemoryProjectTree();
    public problems: readonly BlueprintReportProblem[] = [];
    public replays: ReadonlyMap<string, BlueprintReplayNote> = new Map();
    public palette: readonly BlueprintPaletteEntry[] = TEST_PALETTE;
    public worldSession: FakeProjectWorldSession | undefined;
    public readonly editorWorld = new FakeInspectedWorld();
    private readonly named = new Map<string, Entity>();
    private readonly registry: ComponentSchemaRegistry;
    private readonly root: Entity;

    public constructor(platform: Platform, backend: RenderBackendKind) {
        super(new App({platform}).createWorld());
        const world = this.world;
        insertRenderBackendMarker(world, backend);
        createSystems(world, [...BLUEPRINT_SYSTEMS, ...FIELD_FORM_UI_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_MODAL_SYSTEMS]);
        this.registry = appPanelRegistry(world, {schemas: SCHEMAS, screenWidth: SCREEN_WIDTH, screenHeight: SCREEN_HEIGHT});
        this.root = world.entityManager.createEntity("root", [Object.assign(new UiLayout(), {direction: "row"})]);
        for (const panelName of PANEL_NAMES) this.addPanel(panelName);
        const project = this.project = world.resources.getOrCreate(EditorAppProject);
        project.ui.bind(world);
        world.resources.getOrCreate(UiKeyHandlers).addAfterTextField(new EditorAppCommandKeys(world, project.commands, () => project.workspace));
    }

    public withHierarchy(): this {
        createSystems(this.world, HIERARCHY_SYSTEMS);
        this.addPanel(HIERARCHY_PANEL_NAME);
        this.world.entityManager.getComponent<UiList>(this.entity(HIERARCHY_TREE_NAME), UiList)!.rowPrefab = new PrefabAsset(HIERARCHY_ROW_PREFAB.path, parseSceneDocument(HIERARCHY_ROW_PREFAB.document));
        return this;
    }

    private addPanel(panelName: string): void {
        loadPanelInto(this.world, this.registry, panelName, this.named);
        this.world.entityManager.addComponent(this.entity(panelName), new Parent(this.root));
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
        const session = this.worldSession = openFakeWorkspace(this.project, this.editorWorld.client, this.files);
        session.services = {
            path: "/fixture", name: "Fixture", buildUnavailableReason: undefined, generate: NOT_USED, targetReport: NOT_USED, packageProject: NOT_USED, editorSettings: NOT_USED, updateEditorSettings: NOT_USED,
            blueprintReport: request => Promise.resolve(this.reportOf(request.text, request.path)),
        };
        await this.settle();
        this.project.blueprints.open(path);
        await this.settled();
    }

    private reportOf(text: string, path: string) {
        const report = reportFor(blueprintStateOf(text, path));
        const nodes = report.nodes.map((node): BlueprintReportNode => {
            const replay = this.replays.get(node.id);
            return replay === undefined ? node : {...node, replay};
        });
        return {...report, nodes, palette: this.palette, problems: this.problems};
    }

    public entityNamed(name: string): Entity {
        let found: Entity | undefined;
        new EntityQuery(this.world, [UiRect]).stream({}, {includeEntity: true, includeDisabled: true}).forEach(({entity}) => {
            if (this.world.entityManager.nameOf(entity) === name) found = entity;
        });
        if (found === undefined) throw new Error(`no entity named ${name}`);
        return found;
    }

    public entitiesWith(predicate: (entity: Entity) => boolean): Entity[] {
        const found: Entity[] = [];
        new EntityQuery(this.world, [UiRect]).stream({}, {includeEntity: true}).forEach(({entity}) => {
            if (predicate(entity)) found.push(entity);
        });
        return found;
    }

    public literal(nodeId: string, pin: string): Entity {
        const entityManager = this.world.entityManager;
        const [found] = this.entitiesWith(entity => {
            const marker = entityManager.getComponent<EditorAppBlueprintLiteral>(entity, EditorAppBlueprintLiteral);
            return marker?.node === nodeId && marker.pin === pin;
        });
        if (found === undefined) throw new Error(`node ${nodeId} shows no value for ${pin}`);
        return found;
    }

    public fieldWidget(typeName: string, key: string): Entity {
        const forms = [...this.world.resources.getOrCreate(EditorAppFieldForms).forms];
        const binding = forms.map(form => form.bindingOf(typeName, key)).find(found => found !== undefined);
        if (binding === undefined) throw new Error(`the Inspector shows no ${typeName}.${key}`);
        return binding.drawer.widgets[FIRST_WIDGET];
    }

    public nodeBoxes(): BlueprintNodeBoxes {
        return nodeBoxesOf(this.canvas.editor.layout!, this.canvas.view, this.project.blueprints.look.placementStep);
    }

    public headerPoint(nodeId: string): BlueprintPoint {
        const box = this.nodeBoxes().get(nodeId)!;
        return {x: box.left + box.width * HALF, y: box.top + box.header * HALF};
    }

    public pinPoint(reference: string, direction: BlueprintReportPinDirection): BlueprintPoint {
        return pinEndAnchor(this.canvas.editor.layout!, this.nodeBoxes(), reference, direction)!;
    }

    public onScreen(local: BlueprintPoint): BlueprintPoint {
        const box = this.project.blueprints.placement.box!;
        return {x: box.left + local.x, y: box.top + local.y};
    }

    private async clickPoint(point: BlueprintPoint, button: PointerButton): Promise<void> {
        await this.frame({type: "pointerMove", ...point, ...NO_MODIFIERS}, {type: "pointerDown", button, ...point, ...NO_MODIFIERS});
        await this.frame({type: "pointerUp", button, ...point, ...NO_MODIFIERS});
    }

    public async clickAt(x: number, y: number): Promise<void> {
        await this.clickPoint({x, y}, PointerButton.Left);
        await this.settled();
    }

    public async clickCanvas(at: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
        await this.clickPoint(this.onScreen(at), button);
    }

    public async clickNodeHeader(nodeId: string): Promise<void> {
        await this.clickCanvas(this.headerPoint(nodeId));
        await this.settled();
    }

    public async dragCanvas(from: BlueprintPoint, to: BlueprintPoint, button: PointerButton = PointerButton.Left): Promise<void> {
        const start = this.onScreen(from), end = this.onScreen(to);
        await this.frame({type: "pointerMove", ...start, ...NO_MODIFIERS}, {type: "pointerDown", button, ...start, ...NO_MODIFIERS});
        for (let step = 1; step <= DRAG_STEPS; step++) {
            const share = step / DRAG_STEPS;
            await this.frame({type: "pointerMove", x: start.x + (end.x - start.x) * share, y: start.y + (end.y - start.y) * share, ...NO_MODIFIERS});
        }
        await this.frame({type: "pointerUp", button, ...end, ...NO_MODIFIERS});
    }

    public async chord(key: Key, modifiers: Partial<Modifiers>): Promise<void> {
        await this.frame({type: "keyDown", key, repeat: false, ...NO_MODIFIERS, ...modifiers}, {type: "keyUp", key, ...NO_MODIFIERS, ...modifiers});
        await this.settled();
    }

    public detailsSections(): readonly Entity[] {
        const entityManager = this.world.entityManager, root = this.entityNamed(DETAILS_ROOT_NAME);
        return (entityManager.getComponent<Children>(root, Children)?.children ?? NO_ENTITIES).filter(child => entityManager.hasComponent(child, UiFoldout));
    }

    public detailsSectionHeadings(): readonly string[] {
        return this.detailsSections().map(section => this.component(section, UiFoldout).label);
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
