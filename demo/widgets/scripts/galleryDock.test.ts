import {beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {Parent} from "@jsengine/engine/translation";
import {
    EMPTY_DOCK_LAYOUT,
    findDockSplit,
    UI_DOCK_SYSTEMS,
    UI_DRAG_DROP_SYSTEMS,
    UI_INPUT_SYSTEMS,
    UI_SPLIT_SYSTEMS,
    UI_TABS_SYSTEMS,
    UiDock,
    UiDockState,
    UiLayout,
    UiTabs,
    UiText,
} from "@jsengine/engine/ui";
import {GalleryDock, GalleryPanel} from "./components";
import {galleryConsoleLine} from "./galleryConsole";
import {GalleryDockSystem} from "./galleryDock";
import {CONSOLE_PANEL, galleryDockLayout, galleryDockStatus, HIERARCHY_PANEL, INSPECTOR_PANEL, ROWS_PANEL, toggledGalleryPanel} from "./galleryDockLayout";
import {PANEL_ITEM_PREFIX, RESET_LAYOUT_ID} from "./galleryMenuBar";
import {galleryMenuDockChange} from "./galleryMenus";

const SCREEN_WIDTH = 100;
const SCREEN_HEIGHT = 30;
const SETTLE_STEPS = 5;

describe("the gallery dock layout", () => {
    test("Rows and Console share the left stack, Hierarchy sits in the middle and the Inspector on the right", () => {
        expect(galleryDockStatus(galleryDockLayout())).toBe("dock: row([*rows,console] [*hierarchy] [*inspector])");
        expect(galleryDockStatus(EMPTY_DOCK_LAYOUT)).toBe("dock: empty");
    });

    test("toggling a panel closes it when open and brings it back where it was", () => {
        const closed = toggledGalleryPanel(galleryDockLayout(), CONSOLE_PANEL);
        expect(galleryDockStatus(closed)).toBe("dock: row([*rows] [*hierarchy] [*inspector])");
        expect(galleryDockStatus(toggledGalleryPanel(closed, CONSOLE_PANEL))).toBe("dock: row([rows,*console] [*hierarchy] [*inspector])");
    });

    test("an Inspector closed with its own stack comes back on the right with its old share", () => {
        const layout = galleryDockLayout();
        const reopened = toggledGalleryPanel(toggledGalleryPanel(layout, INSPECTOR_PANEL), INSPECTOR_PANEL);
        expect(galleryDockStatus(reopened)).toBe("dock: row([*rows,console] [*hierarchy] [*inspector])");
        expect(findDockSplit(reopened, "split-1")!.sizes.map(size => Math.round(size * 100))).toEqual([30, 32, 38]);
    });

    test("the View menu's panel items toggle their panel and Reset Layout restores the start layout", () => {
        const hidden = galleryMenuDockChange(PANEL_ITEM_PREFIX + HIERARCHY_PANEL)!(galleryDockLayout());
        expect(galleryDockStatus(hidden)).toBe("dock: row([*rows,console] [*inspector])");
        expect(galleryDockStatus(galleryMenuDockChange(RESET_LAYOUT_ID)!(hidden))).toBe(galleryDockStatus(galleryDockLayout()));
        expect(galleryMenuDockChange("view.wordWrap")).toBeUndefined();
    });

    test("console lines carry a running time, a level and a message", () => {
        expect(galleryConsoleLine(0)).toBe("00:00.000 [info ] scene loaded: gallery.scene.json");
        expect(galleryConsoleLine(245)).toBe("01:01.250 [error] drop rejected: a node cannot move into its own subtree");
    });
});

describe("GalleryDockSystem", () => {
    let world: World;
    let dock: Entity;
    let status: Entity;
    const contents = new Map<string, Entity>();

    function settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, GalleryDockSystem]);
        const entityManager = world.entityManager;
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        status = entityManager.createEntity("status", [new UiText(), new Parent(root)]);
        dock = entityManager.createEntity("dock", [new UiDock(), Object.assign(new GalleryDock(), {status}), new Parent(root)]);
        const holder = entityManager.createEntity("holder", [new UiLayout(), new Parent(root)]);
        entityManager.setEnabledState(holder, false);
        for (const [panel, title] of [[ROWS_PANEL, "Rows"], [CONSOLE_PANEL, "Console"], [HIERARCHY_PANEL, "Hierarchy"], [INSPECTOR_PANEL, "Inspector"]]) {
            contents.set(panel, entityManager.createEntity(panel, [Object.assign(new UiText(), {text: title}), Object.assign(new GalleryPanel(), {panel, title}), new Parent(holder)]));
        }
        settle();
    });

    test("an empty dock gets the gallery layout, its panels take their content and titles from the gallery panels, and the status line names the layout", () => {
        const entityManager = world.entityManager;
        const state = entityManager.getComponent<UiDockState>(dock, UiDockState)!;
        expect(state.built).toBe(entityManager.getComponent<UiDock>(dock, UiDock)!.layout);
        expect(entityManager.getComponent<UiTabs>(state.nodes.get("stack-2")!, UiTabs)!.titles).toEqual(["Rows", "Console"]);
        expect(entityManager.getComponent<Parent>(contents.get(HIERARCHY_PANEL)!, Parent)!.entity).toBe(state.pages.get(HIERARCHY_PANEL));
        expect(entityManager.getComponent<UiText>(status, UiText)!.text).toBe(galleryDockStatus(galleryDockLayout()));
    });
});
