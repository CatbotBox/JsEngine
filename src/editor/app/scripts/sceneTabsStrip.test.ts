import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import {Children} from "@jsengine/engine/translation";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_MENU_SYSTEMS, UI_POPUP_SYSTEMS, UI_TABS_SYSTEMS, UiRect, UiTabs, UiTabsState, UiText} from "@jsengine/engine/ui";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {MemoryProjectTree} from "../../model/memoryProjectTree";
import type {EditorSceneTab} from "../../model/sceneDocuments";
import {UNTITLED_SCENE_NAME} from "../../model/sceneTabs";
import {loadAppPanel} from "./appPanelLoading";
import {openFakeWorkspace} from "./appTestWorkspace";
import {AppUiTestWorld} from "./appUiTestWorld";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppPrefabBreadcrumbSystem} from "./prefabBreadcrumb";
import {EditorAppSceneTabsSystem} from "./sceneTabsStrip";
import {SCENE_PANEL_SCHEMAS} from "./sceneViewTestHarness";

const ENEMY = "prefabs/enemy.prefab.json";
const SCREEN_WIDTH = 60;
const SCREEN_HEIGHT = 20;
const SCENE_TAB = 0;
const PREFAB_TAB = 1;

class SceneTabsTestWorld extends AppUiTestWorld {
    public readonly project: EditorAppProject;
    public readonly strip: Entity;
    public readonly breadcrumb: Entity;

    public constructor() {
        super(new World({platform: new MemoryPlatform()}));
        createSystems(this.world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_POPUP_SYSTEMS, ...UI_MENU_SYSTEMS, EditorAppSceneTabsSystem, EditorAppPrefabBreadcrumbSystem]);
        const named = loadAppPanel(this.world, {
            panelName: "scenePanel",
            schemas: SCENE_PANEL_SCHEMAS,
            screenWidth: SCREEN_WIDTH,
            screenHeight: SCREEN_HEIGHT,
        });
        this.strip = named.get("sceneTabs")!;
        this.breadcrumb = named.get("prefabBreadcrumb")!;
        this.project = this.world.resources.getOrCreate(EditorAppProject);
    }

    public titles(): readonly string[] {
        return this.component(this.strip, UiTabs).titles;
    }

    public async pressTitle(index: number, button: PointerButton): Promise<void> {
        const rect = this.component(this.component(this.strip, UiTabsState).titles[index], UiRect);
        const x = rect.x + rect.width * HALF, y = rect.y + rect.height * HALF;
        await this.frame({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button, x, y, ...NO_MODIFIERS});
        await this.frame({type: "pointerUp", button, x, y, ...NO_MODIFIERS});
    }

    public breadcrumbTexts(): string[] {
        const entityManager = this.world.entityManager;
        const childrenOf = (entity: Entity): readonly Entity[] => entityManager.getComponent<Children>(entity, Children)?.children ?? [];
        return childrenOf(this.breadcrumb).flatMap(childrenOf).map(child => this.component(child, UiText).text);
    }

    public menuLabels(): string[] {
        const items = this.world.getOrCreateSystem(EditorAppSceneTabsSystem).menu?.items ?? [];
        return items.map(item => item.kind === "separator" ? "-" : item.label);
    }
}

const worlds: SceneTabsTestWorld[] = [];

afterEach(() => {
    for (const world of worlds.splice(0)) world.project.dispose();
});

async function withPrefabTab() {
    const app = new SceneTabsTestWorld();
    worlds.push(app);
    openFakeWorkspace(app.project, new FakeEditorWorld().client, new MemoryProjectTree());
    await app.settle();
    const workspace = app.project.workspace!;
    const tabs = workspace.scenes.tabs;
    const prefab = tabs.add("prefab", tabs.active.key);
    prefab.scenes.push(tabs.entry(ENEMY, null));
    const activated: EditorSceneTab[] = [], closed: EditorSceneTab[] = [];
    workspace.scenes.activate = async tab => {
        activated.push(tab);
        tabs.activate(tab);
        return true;
    };
    workspace.scenes.closeTab = async tab => {
        closed.push(tab);
    };
    await app.settle();
    return {app, tabs, prefab, activated, closed};
}

describe("the editor app's scene tab strip", () => {
    test("shows one tab per open scene or prefab, closable only when there are several", async () => {
        const app = new SceneTabsTestWorld();
        worlds.push(app);
        openFakeWorkspace(app.project, new FakeEditorWorld().client, new MemoryProjectTree());
        await app.settle();
        expect([app.titles(), app.component(app.strip, UiTabs).closable]).toEqual([[UNTITLED_SCENE_NAME], false]);
        const {app: withTwo} = await withPrefabTab();
        expect([withTwo.titles(), withTwo.component(withTwo.strip, UiTabs).closable]).toEqual([[UNTITLED_SCENE_NAME, "enemy"], true]);
    });

    test("a click switches the active scene tab and a prefab tab shows its breadcrumb", async () => {
        const {app, prefab, activated} = await withPrefabTab();
        expect(app.breadcrumbTexts()).toEqual([]);
        await app.pressTitle(PREFAB_TAB, PointerButton.Left);
        await app.settle();
        expect(activated).toEqual([prefab]);
        expect(app.component(app.strip, UiTabs).active).toBe(PREFAB_TAB);
        expect(app.breadcrumbTexts()).toEqual(["Prefab", UNTITLED_SCENE_NAME, "▸", "enemy"]);
    });

    test("a refused switch puts the strip back on the tab that stayed active", async () => {
        const {app, tabs} = await withPrefabTab();
        app.project.workspace!.scenes.activate = async () => false;
        await app.pressTitle(PREFAB_TAB, PointerButton.Left);
        await app.settle();
        expect(app.component(app.strip, UiTabs).active).toBe(tabs.tabs.indexOf(tabs.active));
    });

    test("a middle click closes a tab through Close Tab, and a right click opens the tab's menu", async () => {
        const {app, tabs, closed} = await withPrefabTab();
        await app.pressTitle(SCENE_TAB, PointerButton.Middle);
        await app.settle();
        expect(closed).toEqual([tabs.tabs[SCENE_TAB]]);
        await app.pressTitle(PREFAB_TAB, PointerButton.Right);
        expect(app.menuLabels()).toEqual(["Close Tab"]);
        await app.pressTitle(SCENE_TAB, PointerButton.Right);
        expect(app.menuLabels()).toEqual(["Save", "Save As…", "-", "Close Tab"]);
    });
});
