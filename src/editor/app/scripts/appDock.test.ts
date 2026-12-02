import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {
    dockStacks,
    openDockPanels,
    UI_DOCK_SYSTEMS,
    UI_DRAG_DROP_SYSTEMS,
    UI_INPUT_SYSTEMS,
    UI_SPLIT_SYSTEMS,
    UI_TABS_SYSTEMS,
    UiDock,
    UiDockState,
    UiLayout,
    UiTabs,
} from "@jsengine/engine/ui";
import {BOTTOM_PANELS, DOCK_PANEL_KINDS} from "../../project/dockPanelIds";
import editorScene from "../scenes/editor.scene.json";
import {EditorAppDockSystem} from "./appDock";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock, EditorAppPanel} from "./components";

const SCREEN_WIDTH = 160;
const SCREEN_HEIGHT = 48;
const SETTLE_STEPS = 5;
const PANEL_COMPONENT = "EditorAppPanel";

interface ScenePanel {
    readonly panel: string;
    readonly title: string;
}

function scenePanels(): ScenePanel[] {
    return editorScene.entities.flatMap(entity => {
        const panel = (entity.components as Record<string, unknown>)[PANEL_COMPONENT] as ScenePanel | undefined;
        return panel === undefined ? [] : [panel];
    });
}

describe("the editor app dock layout", () => {
    test("Hierarchy, Scene and Game sit side by side over the bottom panels, with the Inspector on the right, like the DOM editor's default", () => {
        const layout = editorAppDockLayout();
        expect(dockStacks(layout.root).map(stack => [...stack.panels])).toEqual([["hierarchy", "systems"], ["scene"], ["game"], [...BOTTOM_PANELS], ["inspector", "entitySystems"]]);
        expect(dockStacks(layout.root).find(stack => stack.id === "stack-7")!.active).toBe("project");
    });

    test("every DOM editor panel kind is open once", () => {
        expect([...openDockPanels(editorAppDockLayout())].sort()).toEqual([...DOCK_PANEL_KINDS].sort());
    });

    test("the start scene holds one titled panel for each panel in the layout", () => {
        const panels = scenePanels();
        expect(panels.map(panel => panel.panel).sort()).toEqual([...openDockPanels(editorAppDockLayout())].sort());
        expect(panels.filter(panel => panel.title.length === 0)).toEqual([]);
    });
});

describe("EditorAppDockSystem", () => {
    let world: World;
    let dock: Entity;
    const contents = new Map<string, Entity>();

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, EditorAppDockSystem]);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        dock = entityManager.createEntity("dock", [new UiDock(), new EditorAppDock(), new Parent(root)]);
        const holder = entityManager.createEntity("holder", [new UiLayout(), new Parent(root)]);
        entityManager.setEnabledState(holder, false);
        for (const {panel, title} of scenePanels()) {
            contents.set(panel, entityManager.createEntity(panel, [new UiLayout(), Object.assign(new EditorAppPanel(), {panel, title}), new Parent(holder)]));
        }
        settle();
    });

    test("an empty dock gets the editor layout and its panels take their content and titles from the editor panels", () => {
        const entityManager = world.entityManager;
        const state = entityManager.getComponent<UiDockState>(dock, UiDockState)!;
        expect(state.built).toBe(entityManager.getComponent<UiDock>(dock, UiDock)!.layout);
        expect(entityManager.getComponent<UiTabs>(state.nodes.get("stack-7")!, UiTabs)!.titles).toEqual(["Project", "Console", "History", "Settings", "Data Assets", "Network"]);
        expect(entityManager.getComponent<Parent>(contents.get("inspector")!, Parent)!.entity).toBe(state.pages.get("inspector"));
    });
});
