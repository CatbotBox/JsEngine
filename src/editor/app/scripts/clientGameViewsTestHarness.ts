import {EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import type {Platform} from "@jsengine/engine/platform";
import {ComponentSchemaRegistry, platformSceneAssetLoader, prefabSpawnerOf, registerEngineComponentSchemas, registerSchemaEntries} from "@jsengine/engine/scene";
import {UiDock, UiLayoutSystem} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import type {DockPanelId} from "../../project/dockPanelIds";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppClientGameViewsSystem} from "./clientGameViews";
import {EditorAppGameView, EditorAppPanel} from "./components";
import {dockScenePanels} from "./dockTestHarness";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppFloatingPanelsSystem} from "./floatingPanels";
import {EditorAppGameInputSystem} from "./gameInput";
import {EditorAppGameStatsSystem} from "./gameStatsOverlay";
import {EditorAppGameViewFrameSystem} from "./gameViewFrame";
import {LOOK_ROLE_SCHEMA} from "./lookComponents";
import {EditorAppGameStats} from "./menuComponents";

const INCLUDE_DISABLED = true;
const EVERY_ENTITY = {includeEntity: true as const, includeDisabled: INCLUDE_DISABLED};

export class ClientGameViewsTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly dock: Entity;

    public constructor(platform: Platform) {
        super(new World({platform}));
        const world = this.world;
        this.dock = dockScenePanels(world, [UiLayoutSystem, EditorAppFloatingPanelsSystem, EditorAppClientGameViewsSystem, EditorAppGameInputSystem, EditorAppGameViewFrameSystem, EditorAppGameStatsSystem]).dock;
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        registerSchemaEntries(registry, [{kind: "component", ctor: EditorAppGameStats, name: EditorAppGameStats.name, fields: []}, LOOK_ROLE_SCHEMA]);
        prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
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
