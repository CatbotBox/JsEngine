import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {Modifiers} from "@jsengine/engine/input";
import type {Platform} from "@jsengine/engine/platform";
import type {SchemaEntry} from "@jsengine/engine/scene";
import {UI_BUTTON_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS} from "@jsengine/engine/ui";
import {SCENE_OVERLAY_UNITS_PER_ROW} from "../../model/sceneViewArea";
import type {ScreenPoint} from "../../model/viewProjection";
import {AppUiTestWorld} from "./appUiTestWorld";
import {loadAppPanel} from "./appPanelLoading";
import {EditorAppCommandButton, EditorAppEmitterButtons, EditorAppSceneProblem, EditorAppSceneView, EditorAppTileList, EditorAppTileName, EditorAppTilePalette} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppEmitterButtonsSystem} from "./sceneViewEmitters";
import {EditorAppSceneInputSystem} from "./sceneViewInput";
import {EditorAppSceneOverlaySystem} from "./sceneViewOverlay";
import {EditorAppSceneViewSystem} from "./sceneViewPanel";
import {EditorAppSceneProblemSystem} from "./sceneViewProblem";
import {EditorAppPrefabBreadcrumb, EditorAppSceneTabs, EditorAppSelectionName} from "./sceneTabsComponents";
import {EditorAppSelectionNamesSystem} from "./selectionNames";
import {EditorAppTilePaletteSystem} from "./sceneViewTiles";
import type {EditorAppSceneView as BoundSceneView} from "./sceneViews";
import {BLUEPRINT_VIEW_COMPONENTS} from "./blueprintComponents";
import {EditorAppToolbarSystem} from "./toolbar";

const SCENE_PANEL_NAME = "scenePanel";
export const SCENE_VIEW_SCHEMAS: readonly SchemaEntry[] = [
    {kind: "component", ctor: EditorAppSceneView, name: EditorAppSceneView.name, fields: [{key: "view", kind: "string", nullable: false}]},
    {kind: "component", ctor: EditorAppCommandButton, name: EditorAppCommandButton.name, fields: [{key: "command", kind: "string", nullable: false}]},
    ...[EditorAppSceneProblem, EditorAppEmitterButtons, EditorAppTilePalette, EditorAppTileList, EditorAppTileName].map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []})),
];
export const SCENE_PANEL_SCHEMAS: readonly SchemaEntry[] = [
    ...SCENE_VIEW_SCHEMAS,
    ...[EditorAppSceneTabs, EditorAppPrefabBreadcrumb, EditorAppSelectionName, ...BLUEPRINT_VIEW_COMPONENTS].map((ctor): SchemaEntry => ({kind: "component", ctor, name: ctor.name, fields: []})),
];
const SCENE_VIEW_NAME = "sceneView";
const SCENE_PROBLEM_NAME = "sceneViewProblem";
export const SCENE_SCREEN_WIDTH = 60;
export const SCENE_SCREEN_HEIGHT = 30;
const DRAG_STEPS = 4;

export class SceneViewTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly view: Entity;
    public readonly problem: Entity;
    private readonly named: ReadonlyMap<string, Entity>;

    public constructor(platform: Platform, sharedProjectOrNone?: EditorAppProject) {
        super(new World({platform}));
        const world = this.world;
        if (sharedProjectOrNone !== undefined) world.resources.insert(sharedProjectOrNone);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, EditorAppToolbarSystem, EditorAppEmitterButtonsSystem, EditorAppTilePaletteSystem, EditorAppSceneViewSystem, EditorAppSceneInputSystem, EditorAppSceneOverlaySystem, EditorAppSelectionNamesSystem, EditorAppSceneProblemSystem]);
        const named = this.named = loadAppPanel(world, {
            panelName: SCENE_PANEL_NAME,
            schemas: SCENE_PANEL_SCHEMAS,
            screenWidth: SCENE_SCREEN_WIDTH,
            screenHeight: SCENE_SCREEN_HEIGHT,
        });
        const view = named.get(SCENE_VIEW_NAME);
        if (view === undefined) throw new Error(`the Scene panel has no entity named ${SCENE_VIEW_NAME}`);
        this.view = view;
        this.problem = named.get(SCENE_PROBLEM_NAME)!;
        this.project = world.resources.getOrCreate(EditorAppProject);
    }

    public entity(name: string): Entity {
        const found = this.named.get(name);
        if (found === undefined) throw new Error(`the Scene panel has no entity named ${name}`);
        return found;
    }

    public get bound(): BoundSceneView | undefined {
        return this.project.sceneViews.all.find(view => view.entity === this.view);
    }

    public screenPointOf(overlay: ScreenPoint): ScreenPoint {
        const area = this.bound?.area;
        if (area === undefined) throw new Error("the Scene view has no laid-out area yet");
        return {x: area.left + overlay.x, y: area.top + overlay.y / SCENE_OVERLAY_UNITS_PER_ROW};
    }

    public async drag(fromOverlay: ScreenPoint, toOverlay: ScreenPoint, modifiers: Modifiers = NO_MODIFIERS, button: PointerButton = PointerButton.Left): Promise<void> {
        const from = this.screenPointOf(fromOverlay), to = this.screenPointOf(toOverlay);
        await this.frame({type: "pointerMove", ...from, ...modifiers}, {type: "pointerDown", button, ...from, ...modifiers});
        for (let step = 1; step <= DRAG_STEPS; step++) {
            const share = step / DRAG_STEPS;
            await this.frame({type: "pointerMove", x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share, ...modifiers});
        }
        await this.frame({type: "pointerUp", button, ...to, ...modifiers});
    }

    public dispose(): void {
        this.project.dispose();
    }
}
