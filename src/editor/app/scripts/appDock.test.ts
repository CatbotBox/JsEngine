import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {Parent} from "@jsengine/engine/translation";
import {
    builtInUiTabsTheme,
    dockStacks,
    openDockPanels,
    UI_MENU_SYSTEMS,
    UI_POPUP_SYSTEMS,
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
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppBlueprintView} from "./blueprintComponents";
import {EditorAppBlueprintViewSystem} from "./blueprintViewPanel";
import {dockTabTargetOf, EditorAppDockTabMenuSystem} from "./dockTabMenu";
import {dockScenePanels} from "./dockTestHarness";
import {EditorAppProject} from "./editorAppProject";
import {OTHERS_SELECTIONS_LABEL} from "../../model/viewCommands";

const SETTLE_STEPS = 5;
const BOTTOM_STACK = "stack-7";
const CONSOLE_TAB = 1;
const SCENE_TAB = 0;
const GAME_TAB = 0;
const BLUEPRINT_TAB = 1;
const MENU_LABELS = ["Close Tab", "Maximize"];
const SCENE_STACK = "stack-5";
const GAME_STACK = "stack-6";

describe("the editor app dock layout", () => {
    test("Hierarchy, Scene and Game with Blueprint behind it sit side by side over the bottom panels, with the Inspector on the right", () => {
        const layout = editorAppDockLayout();
        expect(dockStacks(layout.root).map(stack => [...stack.panels])).toEqual([["hierarchy", "systems"], ["scene", "ui", "code"], ["game", "blueprint"], [...BOTTOM_PANELS], ["inspector", "entitySystems"]]);
        expect(dockStacks(layout.root).find(stack => stack.id === "stack-7")!.active).toBe("project");
    });

    test("every panel kind is open once", () => {
        expect([...openDockPanels(editorAppDockLayout())].sort()).toEqual([...DOCK_PANEL_KINDS].sort());
    });
});

describe("EditorAppDockSystem", () => {
    let world: World;
    let dock: Entity;
    let contents: ReadonlyMap<string, Entity>;

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        ({dock, contents} = dockScenePanels(world));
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

    function menuLabelsAt(title: Entity): readonly string[] {
        const rect = world.entityManager.getComponent<UiRect>(title, UiRect)!;
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        const input = world.resources.getOrCreate(Input);
        for (const event of [{type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Right, x, y, ...NO_MODIFIERS}, {type: "pointerUp", button: PointerButton.Right, x, y, ...NO_MODIFIERS}] as const) input.enqueue(event);
        settle();
        const labels: string[] = [];
        new EntityQuery(world, [UiMenu]).stream({read: {menu: UiMenu}}).forEach(({menu}) => {
            for (const item of menu.items) if (item.kind !== "separator") labels.push(item.label);
        });
        return labels;
    }

    for (const {panel, stack, tab, leading} of [
        {panel: "console", stack: BOTTOM_STACK, tab: CONSOLE_TAB, leading: MENU_LABELS},
        {panel: "scene", stack: SCENE_STACK, tab: SCENE_TAB, leading: [OTHERS_SELECTIONS_LABEL, ...MENU_LABELS]},
    ]) test(`a right click on the ${panel} tab's title opens the tab menu for that panel`, () => {
        const entityManager = world.entityManager;
        createSystems(world, [...UI_POPUP_SYSTEMS, ...UI_MENU_SYSTEMS, EditorAppDockTabMenuSystem]);
        const state = entityManager.getComponent<UiDockState>(dock, UiDockState)!;
        const title = entityManager.getComponent<UiTabsState>(state.nodes.get(stack)!, UiTabsState)!.titles[tab];
        expect(dockTabTargetOf(world, title)?.panel).toBe(panel);
        expect(menuLabelsAt(title).slice(0, leading.length)).toEqual(leading);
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
