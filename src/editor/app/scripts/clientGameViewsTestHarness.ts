import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {ComponentSchemaRegistry, platformSceneAssetLoader, prefabSpawnerOf, registerEngineComponentSchemas, registerSchemaEntries} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {UI_DOCK_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS, UI_SPLIT_SYSTEMS, UI_TABS_SYSTEMS, UiDock, UiLayout, UiLayoutSystem, UiSize} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import type {DockPanelId} from "../../project/dockPanelIds";
import editorScene from "../scenes/editor.scene.json";
import {EditorAppDockSystem} from "./appDock";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppClientGameViewsSystem} from "./clientGameViews";
import {EditorAppDock, EditorAppGameView, EditorAppPanel} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppFloatingPanelsSystem} from "./floatingPanels";
import {EditorAppGameInputSystem} from "./gameInput";
import {EditorAppGameStatsSystem} from "./gameStatsOverlay";
import {EditorAppGameViewFrameSystem} from "./gameViewFrame";
import {LOOK_ROLE_SCHEMA} from "./lookComponents";
import {EditorAppGameStats} from "./menuComponents";

interface ScenePanel {
    readonly panel: string;
    readonly title: string;
}

export const CLIENT_VIEWS_SCREEN_WIDTH = 160;
export const CLIENT_VIEWS_SCREEN_HEIGHT = 48;

const PANEL_COMPONENT = "EditorAppPanel";
const HIDDEN = false;
const FILL = 1;
const INCLUDE_DISABLED = true;
const EVERY_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

function scenePanels(): ScenePanel[] {
    return editorScene.entities.flatMap(entity => {
        const panel = (entity.components as Record<string, unknown>)[PANEL_COMPONENT] as ScenePanel | undefined;
        return panel === undefined ? [] : [panel];
    });
}

export class ClientGameViewsTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly dock: Entity;

    public constructor(platform: Platform) {
        super(new World({platform}));
        const world = this.world, entityManager = world.entityManager;
        createSystems(world, [
            ...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, UiLayoutSystem,
            EditorAppDockSystem, EditorAppFloatingPanelsSystem, EditorAppClientGameViewsSystem, EditorAppGameInputSystem, EditorAppGameViewFrameSystem, EditorAppGameStatsSystem,
        ]);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        registerSchemaEntries(registry, [{kind: "component", ctor: EditorAppGameStats, name: EditorAppGameStats.name, fields: []}, LOOK_ROLE_SCHEMA]);
        prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = CLIENT_VIEWS_SCREEN_WIDTH;
        screenSize.y = CLIENT_VIEWS_SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        this.dock = entityManager.createEntity("dock", [new UiDock(), new EditorAppDock(), Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL}), new Parent(root)]);
        const holder = entityManager.createEntity("holder", [new UiLayout(), new Parent(root)]);
        entityManager.setEnabledState(holder, HIDDEN);
        for (const {panel, title} of scenePanels()) entityManager.createEntity(panel, [new UiLayout(), Object.assign(new EditorAppPanel(), {panel, title}), new Parent(holder)]);
        this.project = world.resources.getOrCreate(EditorAppProject);
        this.project.ui.bind(world);
    }

    public get layout(): DockLayout<DockPanelId> {
        return this.component(this.dock, UiDock).layout as DockLayout<DockPanelId>;
    }

    public panelOf(panel: DockPanelId): Entity | undefined {
        let found: Entity | undefined;
        new EntityQuery(this.world, [EditorAppPanel]).stream({read: {shown: EditorAppPanel}}, EVERY_ENTITY).forEach(({entity, shown}) => {
            if (shown.panel === panel) found = entity;
        });
        return found;
    }

    public viewOf(client: number): Entity | undefined {
        let found: Entity | undefined;
        new EntityQuery(this.world, [EditorAppGameView]).stream({read: {marker: EditorAppGameView}}, EVERY_ENTITY).forEach(({entity, marker}) => {
            if (marker.client === client) found = entity;
        });
        return found;
    }

    public statsOverlays(): Entity[] {
        const found: Entity[] = [];
        new EntityQuery(this.world, [EditorAppGameStats]).stream({read: {stats: EditorAppGameStats}}, EVERY_ENTITY).forEach(({entity}) => found.push(entity));
        return found;
    }

    public dispose(): void {
        this.project.dispose();
    }
}
