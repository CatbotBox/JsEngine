import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {ComponentSchemaRegistry, parseSceneDocument, platformSceneAssetLoader, prefabSpawnerOf, registerEngineComponentSchemas, registerSchemaEntries} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {stackOfPanel, UI_DOCK_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS, UI_SPLIT_SYSTEMS, UI_TABS_SYSTEMS, UiDock, UiDockState, UiLayout} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import type {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import {SCENE_VIEW_CAMERAS_STORAGE_KEY, storedSceneViewCamera, withSceneViewCamera} from "../../model/sceneViewCameras";
import type {DockPanelId} from "../../project/dockPanelIds";
import sceneViewPrefab from "../prefabs/sceneView.prefab.json";
import editorScene from "../scenes/editor.scene.json";
import {EditorAppDockSystem} from "./appDock";
import {openFakeWorkspace} from "./appTestWorkspace";
import {EditorAppDock, EditorAppPanel, EditorAppSceneProblem, EditorAppSceneView} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppSceneViewSystem} from "./sceneViewPanel";
import {EditorAppSceneViewPanelsSystem} from "./sceneViewPanels";

const SCREEN_WIDTH = 160;
const SCREEN_HEIGHT = 48;
const SECOND_VIEW = "scene:2";
const THIRD_VIEW = "scene:3";
const PANEL_COMPONENT = "EditorAppPanel";
const SCENE_VIEW_NAME = "sceneView";
const PARENT_COMPONENT = "Parent";
const STORED_CAMERA = {kind: "2d" as const, position: [0, 0, 0] as const, rotation: [0, 0, 0, 1] as const};
const HIDDEN = false;

interface ScenePanel {
    readonly panel: string;
    readonly title: string;
}

class SceneViewDockWorld {
    public readonly world = new World({platform: new MemoryPlatform()});
    public readonly project: EditorAppProject;
    public readonly session: FakeProjectWorldSession;
    public readonly dock: Entity;

    public constructor() {
        const world = this.world, entityManager = world.entityManager;
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, EditorAppDockSystem, EditorAppSceneViewPanelsSystem, EditorAppSceneViewSystem]);
        const registry = new ComponentSchemaRegistry();
        registerEngineComponentSchemas(registry);
        registerSchemaEntries(registry, [
            {kind: "component", ctor: EditorAppSceneView, name: EditorAppSceneView.name, fields: [{key: "view", kind: "string", nullable: false}]},
            {kind: "component", ctor: EditorAppSceneProblem, name: EditorAppSceneProblem.name, fields: []},
        ]);
        prefabSpawnerOf(world, registry, platformSceneAssetLoader({files: world.platform.files, inflate: world.platform.inflate}));
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        this.dock = entityManager.createEntity("dock", [new UiDock(), new EditorAppDock(), new Parent(root)]);
        const holder = entityManager.createEntity("holder", [new UiLayout(), new Parent(root)]);
        entityManager.setEnabledState(holder, HIDDEN);
        for (const {panel, title} of scenePanels()) entityManager.createEntity(panel, [new UiLayout(), Object.assign(new EditorAppPanel(), {panel, title}), new Parent(holder)]);
        this.project = world.resources.getOrCreate(EditorAppProject);
        this.project.ui.bind(world);
        this.session = openFakeWorkspace(this.project, new FakeEditorWorld().client, new MemoryProjectTree());
    }

    public get layout(): DockLayout<DockPanelId> {
        return this.world.entityManager.getComponent<UiDock>(this.dock, UiDock)!.layout as DockLayout<DockPanelId>;
    }

    public async settle(): Promise<void> {
        for (let step = 0; step < SETTLE_STEPS; step++) {
            await new Promise(done => setTimeout(done, 0));
            this.world.step();
        }
    }

    public panelOf(view: string): Entity | undefined {
        let found: Entity | undefined;
        new EntityQuery(this.world, [EditorAppPanel]).stream({read: {panel: EditorAppPanel}}, {includeEntity: true, includeDisabled: true}).forEach(({entity, panel}) => {
            if (panel.panel === view) found = entity;
        });
        return found;
    }

    public viewsKeyed(): string[] {
        const views: string[] = [];
        new EntityQuery(this.world, [EditorAppSceneView]).stream({read: {view: EditorAppSceneView}}, {includeDisabled: true}).forEach(({view}) => views.push(view.view));
        return views.sort();
    }
}

const SETTLE_STEPS = 6;

function scenePanels(): ScenePanel[] {
    return editorScene.entities.flatMap(entity => {
        const panel = (entity.components as Record<string, unknown>)[PANEL_COMPONENT] as ScenePanel | undefined;
        return panel === undefined ? [] : [panel];
    });
}

const worlds: SceneViewDockWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.project.dispose();
});

async function docked(): Promise<SceneViewDockWorld> {
    const app = new SceneViewDockWorld();
    worlds.push(app);
    await app.settle();
    return app;
}

describe("the editor app's extra Scene views", () => {
    test("a new Scene view is made from the same parts as the scene's first Scene view", () => {
        const first = editorScene.entities.find(entity => entity.name === SCENE_VIEW_NAME)!;
        const children = editorScene.entities.filter(entity => (entity.components as unknown as Partial<Record<string, {readonly entity: number}>>)[PARENT_COMPONENT]?.entity === first.id);
        const partsOf = (entity: {readonly components: object}): Record<string, unknown> => ({...entity.components, [PARENT_COMPONENT]: undefined});
        expect(parseSceneDocument(sceneViewPrefab).entities.map(partsOf)).toEqual([first, ...children].map(partsOf));
    });

    test("Window > New Scene View docks Scene (2) beside the focused Scene view with its own view, and frames open for it", async () => {
        const app = await docked();
        app.project.commands.window.newSceneView.runAlone();
        await app.settle();
        expect(stackOfPanel(app.layout, SECOND_VIEW)?.id).toBe(stackOfPanel(app.layout, "scene")?.id);
        const panel = app.panelOf(SECOND_VIEW)!;
        expect(app.world.entityManager.getComponent<EditorAppPanel>(panel, EditorAppPanel)!.title).toBe("Scene (2)");
        expect(app.viewsKeyed()).toEqual([SECOND_VIEW]);
        const page = app.world.entityManager.getComponent<UiDockState>(app.dock, UiDockState)!.pages.get(SECOND_VIEW);
        expect(app.world.entityManager.getComponent<Parent>(panel, Parent)!.entity).toBe(page!);
        expect(app.session.sceneViews.openViews.includes(SECOND_VIEW)).toBe(true);
        expect(app.project.sceneViews.focusedView).toBe(SECOND_VIEW);
        app.project.commands.window.newSceneView.runAlone();
        await app.settle();
        expect(app.viewsKeyed()).toEqual([SECOND_VIEW, THIRD_VIEW]);
    });

    test("closing an extra Scene view releases its panel, its frames and its remembered camera", async () => {
        const app = await docked();
        const projectKey = app.project.workspace!.scenes.projectKey();
        app.project.storage.write(SCENE_VIEW_CAMERAS_STORAGE_KEY, withSceneViewCamera(null, projectKey, SECOND_VIEW, STORED_CAMERA));
        app.project.commands.window.newSceneView.runAlone();
        await app.settle();
        app.project.ui.closePanel(SECOND_VIEW);
        await app.settle();
        expect(app.panelOf(SECOND_VIEW)).toBeUndefined();
        expect(app.viewsKeyed()).toEqual([]);
        expect(app.session.sceneViews.openViews.includes(SECOND_VIEW)).toBe(false);
        expect(storedSceneViewCamera(app.project.storage.read(SCENE_VIEW_CAMERAS_STORAGE_KEY), projectKey, SECOND_VIEW)).toBeUndefined();
    });
});
