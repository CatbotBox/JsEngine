import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {
    builtInUiTabsTheme,
    dockStacks,
    openDockPanels,
    UI_DOCK_SYSTEMS,
    UI_DRAG_DROP_SYSTEMS,
    UI_INPUT_SYSTEMS,
    UI_MENU_SYSTEMS,
    UI_POPUP_SYSTEMS,
    UI_SPLIT_SYSTEMS,
    UI_TABS_SYSTEMS,
    UiBox,
    UiDock,
    UiDockState,
    UiLayout,
    UiMenu,
    UiRect,
    UiTabs,
    UiTabsState,
} from "@jsengine/engine/ui";
import {BLUEPRINT_PANEL, BOTTOM_PANELS, DOCK_PANEL_KINDS} from "../../project/dockPanelIds";
import editorScene from "../scenes/editor.scene.json";
import {EditorAppDockSystem} from "./appDock";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock, EditorAppPanel} from "./components";
import {EditorAppBlueprintView} from "./blueprintComponents";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {dockTabTargetOf, EditorAppDockTabMenuSystem} from "./dockTabMenu";
import {EditorAppProject} from "./editorAppProject";

const SCREEN_WIDTH = 160;
const SCREEN_HEIGHT = 48;
const SETTLE_STEPS = 5;
const PANEL_COMPONENT = "EditorAppPanel";
const BOTTOM_STACK = "stack-7";
const CONSOLE_TAB = 1;
const GAME_TAB = 0;
const BLUEPRINT_TAB = 1;
const MENU_LABELS = ["Close Tab", "Maximize"];
const GAME_STACK = "stack-6";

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
    test("Hierarchy, Scene and Game with Blueprint behind it sit side by side over the bottom panels, with the Inspector on the right, like the DOM editor's default", () => {
        const layout = editorAppDockLayout();
        expect(dockStacks(layout.root).map(stack => [...stack.panels])).toEqual([["hierarchy", "systems"], ["scene", "ui"], ["game", "blueprint"], [...BOTTOM_PANELS], ["inspector", "entitySystems"]]);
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

    test("clicking the Console tab of the bottom stack shows the Console page under a Console title that looks active, not the Project title", () => {
        const entityManager = world.entityManager;
        const state = entityManager.getComponent<UiDockState>(dock, UiDockState)!;
        const titles = entityManager.getComponent<UiTabsState>(state.nodes.get(BOTTOM_STACK)!, UiTabsState)!.titles;
        const rect = entityManager.getComponent<UiRect>(titles[CONSOLE_TAB], UiRect)!;
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        const input = world.resources.getOrCreate(Input);
        for (const event of [{type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS}, {type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS}] as const) input.enqueue(event);
        settle();
        const activeBackground = builtInUiTabsTheme().activeBackground;
        const looks = titles.slice(0, CONSOLE_TAB + 1).map(title => entityManager.getComponent<UiBox>(title, UiBox)!.background === activeBackground);
        expect([entityManager.isEnabled(state.pages.get("console")!), entityManager.isEnabled(state.pages.get("project")!), looks]).toEqual([true, false, [false, true]]);
    });

    test("a right click on a tab title opens the DOM editor's tab menu for that panel", () => {
        const entityManager = world.entityManager;
        createSystems(world, [...UI_POPUP_SYSTEMS, ...UI_MENU_SYSTEMS, EditorAppDockTabMenuSystem]);
        const state = entityManager.getComponent<UiDockState>(dock, UiDockState)!;
        const titles = entityManager.getComponent<UiTabsState>(state.nodes.get(BOTTOM_STACK)!, UiTabsState)!.titles;
        expect(dockTabTargetOf(world, titles[CONSOLE_TAB])?.panel).toBe("console");
        const rect = entityManager.getComponent<UiRect>(titles[CONSOLE_TAB], UiRect)!;
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        const input = world.resources.getOrCreate(Input);
        for (const event of [{type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Right, x, y, ...NO_MODIFIERS}, {type: "pointerUp", button: PointerButton.Right, x, y, ...NO_MODIFIERS}] as const) input.enqueue(event);
        settle();
        const labels: string[] = [];
        new EntityQuery(world, [UiMenu]).stream({read: {menu: UiMenu}}).forEach(({menu}) => {
            for (const item of menu.items) if (item.kind !== "separator") labels.push(item.label);
        });
        expect(labels.slice(0, MENU_LABELS.length)).toEqual(MENU_LABELS);
    });

    test("opening a graph brings the Blueprint panel to the front of its stack while the Scene view stays shown, and a closed Blueprint panel comes back beside the Game view", () => {
        const entityManager = world.entityManager;
        const project = world.resources.getOrCreate(EditorAppProject);
        project.ui.bind(world);
        createSystems(world, [EditorAppBlueprintViewSystem]);
        entityManager.createEntity("blueprintView", [new UiLayout(), new EditorAppBlueprintView(), new Parent(contents.get(BLUEPRINT_PANEL)!)]);
        const state = entityManager.getComponent<UiDockState>(dock, UiDockState)!;
        const gameStack = (): UiTabs => entityManager.getComponent<UiTabs>(state.nodes.get(GAME_STACK)!, UiTabs)!;
        settle();
        expect([gameStack().titles, gameStack().active, project.blueprints.panelShown]).toEqual([["Game", "Blueprint"], GAME_TAB, false]);
        project.blueprints.revealing = true;
        settle();
        expect([gameStack().active, project.blueprints.panelShown, entityManager.isEnabled(state.pages.get("scene")!)]).toEqual([BLUEPRINT_TAB, true, true]);
        project.ui.closePanel(BLUEPRINT_PANEL);
        settle();
        expect([project.ui.panelOpen(BLUEPRINT_PANEL), project.blueprints.panelShown]).toEqual([false, false]);
        project.blueprints.revealing = true;
        settle();
        expect([gameStack().titles, gameStack().active, project.blueprints.panelShown]).toEqual([["Game", "Blueprint"], BLUEPRINT_TAB, true]);
    });
});
