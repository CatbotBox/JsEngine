import {afterEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {createSystems, EntityQuery, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, NO_MODIFIERS, PointerButton} from "@jsengine/engine/input";
import type {InputEvent} from "@jsengine/engine/input";
import {HALF} from "@jsengine/engine/math";
import type {Platform} from "@jsengine/engine/platform";
import {Camera, ScreenSize} from "@jsengine/engine/rendering";
import {MemorySaveDataStore, SaveData} from "@jsengine/engine/saveData";
import {Parent} from "@jsengine/engine/translation";
import {dockStacks, findDockSplit, findDockStack, isDockPanelOpen, stackOfPanel, UI_DOCK_SYSTEMS, UI_DRAG_DROP_SYSTEMS, UI_INPUT_SYSTEMS, UI_SPLIT_SYSTEMS, UI_TABS_SYSTEMS, UiDock, UiDockState, UiFocusable, UiFocusScope, UiInteractable, UiLayout, UiPointerDowns, UiRect, UiSize, UiSortOrder, UiSplitState, UiWorldView} from "@jsengine/engine/ui";
import type {DockLayout} from "@jsengine/engine/ui";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import type {DockPanelId} from "../../project/dockPanelIds";
import {DOCK_LAYOUT_STORAGE_KEY} from "../../project/dockWindows";
import editorScene from "../scenes/editor.scene.json";
import {EditorAppDockSystem} from "./appDock";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock, EditorAppGameView, EditorAppPanel} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {editorAppStorageOf} from "./editorAppStorage";
import {EditorAppFloatingPanelPart, FLOATING_PANEL_PARTS} from "./floatingPanelComponents";
import {floatingPanelUnder} from "./floatingPanelGestures";
import {EditorAppFloatingPanelsSystem} from "./floatingPanels";
import {EditorAppGameInputSystem} from "./gameInput";

const SCREEN_WIDTH = 160;
const SCREEN_HEIGHT = 48;
const SETTLE_STEPS = 5;
const GAME_PANEL = "game";
const HIDDEN = false;
const FILL = 1;
const PARTS = {read: {shown: EditorAppFloatingPanelPart}};
const WITH_ENTITY = {includeEntity: true as const};
const COLUMN_SPLIT = "split-2";
const FIRST_GAP = 0;
const DRAG_X = 5;
const DRAG_Y = 3;
const BOTTOM_STACK = "stack-7";
const GAME_STACK = "stack-6";
const CONSOLE_INDEX = 1;
const FLOATED_OFFSET_X = 2;
const CONSOLE_PLACE = {x: 30, y: 10, width: 40, height: 16};
const INSPECTOR_PLACE = {x: 50, y: 14, width: 40, height: 16};
const OVERLAP_POINT = {x: 55, y: 20};
const CONSOLE_ONLY_POINT = {x: 35, y: 13};
const VIEW_POINT = {x: 3, y: 2};
const COVERED_ROWS = 2;

function filled(): UiSize {
    return Object.assign(new UiSize(), {widthMode: "fill", width: FILL, heightMode: "fill", height: FILL});
}

class FloatingDockWorld {
    public readonly world: World;
    public readonly project: EditorAppProject;
    public readonly session = new FakeProjectWorldSession("cells");
    public readonly dock: Entity;
    public readonly contents = new Map<string, Entity>();
    public readonly gameView: Entity;

    public constructor(platform: Platform, saveData: SaveData) {
        const world = this.world = new World({platform}), entityManager = world.entityManager;
        world.resources.insert(saveData);
        this.project = world.resources.getOrCreate(EditorAppProject);
        this.project.session = this.session;
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, EditorAppDockSystem, EditorAppFloatingPanelsSystem, EditorAppGameInputSystem]);
        const screenSize = entityManager.getComponent<ScreenSize>(entityManager.createEntity("camera", [new Camera()]), ScreenSize)!;
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        const root = entityManager.createEntity("root", [new UiLayout()]);
        this.dock = entityManager.createEntity("dock", [new UiDock(), new EditorAppDock(), filled(), new Parent(root)]);
        const holder = entityManager.createEntity("holder", [new UiLayout(), new Parent(root)]);
        entityManager.setEnabledState(holder, HIDDEN);
        for (const entity of editorScene.entities) {
            const shown = (entity.components as {EditorAppPanel?: {panel: string, title: string}}).EditorAppPanel;
            if (shown !== undefined) this.contents.set(shown.panel, entityManager.createEntity(shown.panel, [new UiLayout(), filled(), Object.assign(new EditorAppPanel(), shown), new Parent(holder)]));
        }
        this.gameView = entityManager.createEntity("gameView", [
            new Parent(this.contents.get(GAME_PANEL)!), filled(), Object.assign(new UiWorldView(), {source: this.session.frames}),
            Object.assign(new UiInteractable(), {click: false, wheel: true}), new UiFocusable(), new UiFocusScope(), new EditorAppGameView(),
        ]);
    }

    public static async over(platform: Platform, store: MemorySaveDataStore): Promise<FloatingDockWorld> {
        const app = new FloatingDockWorld(platform, await SaveData.open(store));
        app.settle();
        return app;
    }

    public get layout(): DockLayout<DockPanelId> {
        return this.world.entityManager.getComponent<UiDock>(this.dock, UiDock)!.layout as DockLayout<DockPanelId>;
    }

    public settle(): void {
        for (let step = 0; step < SETTLE_STEPS; step++) this.world.step();
    }

    public rect(entity: Entity): UiRect {
        return this.world.entityManager.getComponent<UiRect>(entity, UiRect)!;
    }

    public centreOf(entity: Entity): readonly [number, number] {
        const rect = this.rect(entity);
        return [rect.x + rect.width * HALF, rect.y + rect.height * HALF];
    }

    public press(x: number, y: number): void {
        this.send({type: "pointerMove", x, y, ...NO_MODIFIERS}, {type: "pointerDown", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    }

    public moveTo(x: number, y: number): void {
        this.send({type: "pointerMove", x, y, ...NO_MODIFIERS});
    }

    public release(x: number, y: number): void {
        this.send({type: "pointerUp", button: PointerButton.Left, x, y, ...NO_MODIFIERS});
    }

    public partOf(panel: string, part: string): Entity | undefined {
        let found: Entity | undefined;
        new EntityQuery(this.world, [EditorAppFloatingPanelPart]).stream(PARTS, WITH_ENTITY).forEach(({entity, shown}) => {
            if (shown.panel === panel && shown.part === part) found = entity;
        });
        return found;
    }

    public rootOf(panel: string): Entity | undefined {
        const title = this.partOf(panel, FLOATING_PANEL_PARTS.title);
        return title === undefined ? undefined : this.parentOf(title);
    }

    public parentOf(entity: Entity): Entity | undefined {
        return this.world.entityManager.getComponent<Parent>(entity, Parent)?.entity;
    }

    private send(...events: readonly InputEvent[]): void {
        const input = this.world.resources.getOrCreate(Input);
        for (const event of events) input.enqueue(event);
        this.world.step();
    }
}

const worlds: FloatingDockWorld[] = [];

afterEach(() => {
    for (const app of worlds.splice(0)) app.project.dispose();
});

async function floatingDock(store: MemorySaveDataStore = new MemorySaveDataStore()): Promise<FloatingDockWorld> {
    const app = await FloatingDockWorld.over(new MemoryPlatform(), store);
    worlds.push(app);
    return app;
}

function click(app: FloatingDockWorld, x: number, y: number): void {
    app.press(x, y);
    app.release(x, y);
}

describe("floating panels in the editor app (Window > Float Tab / Dock Tab)", () => {
    test("Float Tab lifts a tab over the dock beside its docked stack, its title drags it, and its close button docks it back in its slot", async () => {
        const app = await floatingDock();
        const stackRect = app.rect(app.world.entityManager.getComponent<UiDockState>(app.dock, UiDockState)!.nodes.get(BOTTOM_STACK)!);
        const [stackX, stackWidth] = [stackRect.x, stackRect.width];
        expect(app.project.commands.window.floatPanel.stateOf("console").enabled).toBe(true);
        app.project.commands.window.floatPanel.runWith("console");
        app.settle();
        const root = app.rootOf("console")!, floated = app.layout.floating[0].bounds;
        expect([app.parentOf(app.contents.get("console")!), floated.x, floated.width, floated.y + floated.height <= SCREEN_HEIGHT]).toEqual([app.partOf("console", "body"), stackX + FLOATED_OFFSET_X, stackWidth, true]);
        expect([app.rect(root).x, app.rect(root).y, app.rect(root).width, app.rect(root).height]).toEqual([floated.x, floated.y, floated.width, floated.height]);
        const [titleX, titleY] = app.centreOf(app.partOf("console", "title")!);
        app.press(titleX, titleY);
        app.moveTo(titleX + DRAG_X, titleY - DRAG_Y);
        app.release(titleX + DRAG_X, titleY - DRAG_Y);
        expect(app.layout.floating[0].bounds).toEqual({...floated, x: floated.x + DRAG_X, y: floated.y - DRAG_Y});
        const [closeX, closeY] = app.centreOf(app.partOf("console", "close")!);
        click(app, closeX, closeY);
        app.settle();
        expect([app.layout.floating, findDockStack(app.layout, BOTTOM_STACK)?.panels[CONSOLE_INDEX], app.rootOf("console")]).toEqual([[], "console", undefined]);
        expect(app.parentOf(app.contents.get("console")!)).toBe(app.world.entityManager.getComponent<UiDockState>(app.dock, UiDockState)!.pages.get("console"));
    });

    test("the grip resizes from the bottom-right corner, and floating panels are remembered in the app's save data for the next run", async () => {
        const store = new MemorySaveDataStore();
        const first = await floatingDock(store);
        first.project.ui.floating.floatPanel("game");
        first.settle();
        const before = first.layout.floating[0].bounds;
        const [gripX, gripY] = first.centreOf(first.partOf("game", "grip")!);
        first.press(gripX, gripY);
        first.moveTo(gripX - DRAG_X, gripY - DRAG_Y);
        first.release(gripX - DRAG_X, gripY - DRAG_Y);
        first.settle();
        const resized = first.layout.floating[0].bounds;
        expect(resized).toEqual({...before, width: before.width - DRAG_X, height: before.height - DRAG_Y});
        await first.world.resources.get(SaveData).flush();
        const next = await floatingDock(store);
        expect(next.layout.floating.map(window => window.bounds)).toEqual([resized]);
        expect(next.parentOf(next.contents.get("game")!)).toBe(next.partOf("game", "body"));
        next.project.commands.window.dockPanel.runWith("game");
        next.settle();
        const defaultStacks = dockStacks(editorAppDockLayout().root).map(stack => stack.id);
        expect([next.layout.floating, stackOfPanel(next.layout, "game")?.id, dockStacks(next.layout.root).map(stack => stack.id), next.rootOf("game")]).toEqual([[], GAME_STACK, defaultStacks, undefined]);
    });

    test("the top floating panel takes the pointer where panels overlap, and a press on a lower one raises it", async () => {
        const app = await floatingDock();
        app.project.ui.floating.floatPanel("console");
        app.project.ui.floating.floatPanel("inspector");
        app.settle();
        app.project.ui.floating.placePanel("console", CONSOLE_PLACE);
        app.project.ui.floating.placePanel("inspector", INSPECTOR_PLACE);
        app.settle();
        const sortOrder = (panel: string): number => app.world.entityManager.getComponent<UiSortOrder>(app.rootOf(panel)!, UiSortOrder)!.order;
        app.press(OVERLAP_POINT.x, OVERLAP_POINT.y);
        expect(app.world.resources.get(UiPointerDowns).origins.map(origin => floatingPanelUnder(app.world, origin))).toEqual(["inspector"]);
        app.release(OVERLAP_POINT.x, OVERLAP_POINT.y);
        app.settle();
        expect(sortOrder("inspector")).toBeGreaterThan(sortOrder("console"));
        click(app, CONSOLE_ONLY_POINT.x, CONSOLE_ONLY_POINT.y);
        app.settle();
        expect(sortOrder("console")).toBeGreaterThan(sortOrder("inspector"));
        app.press(OVERLAP_POINT.x, OVERLAP_POINT.y);
        expect(app.world.resources.get(UiPointerDowns).origins.map(origin => floatingPanelUnder(app.world, origin))).toEqual(["console"]);
    });

    test("a floating Game view still gets the pointer, while a docked one gets nothing where a floating panel covers it", async () => {
        const app = await floatingDock();
        app.project.ui.floating.floatPanel("inspector");
        app.settle();
        const docked = app.rect(app.gameView);
        const [viewX, viewY, viewWidth, viewHeight] = [docked.x, docked.y, docked.width, docked.height];
        app.project.ui.floating.placePanel("inspector", {x: viewX, y: viewY, width: viewWidth, height: viewHeight * HALF});
        app.settle();
        const sent = app.session.sentInput.length;
        click(app, viewX + viewWidth * HALF, viewY + COVERED_ROWS);
        expect(app.session.sentInput.slice(sent).filter(event => event.type === "pointerDown")).toEqual([]);
        click(app, viewX + viewWidth * HALF, viewY + viewHeight - COVERED_ROWS);
        expect(app.session.sentInput.slice(sent).filter(event => event.type === "pointerDown").length).toBe(1);
        app.project.ui.floating.dockPanel("inspector");
        app.project.ui.floating.floatPanel("game");
        app.settle();
        const floating = app.rect(app.gameView);
        app.session.frames.show(floating.width, floating.height);
        app.settle();
        const before = app.session.sentInput.length;
        app.press(floating.x + VIEW_POINT.x, floating.y + VIEW_POINT.y);
        expect(app.session.sentInput.slice(before).filter(event => event.type === "pointerDown")).toEqual([{type: "pointerDown", button: PointerButton.Left, ...VIEW_POINT, ...NO_MODIFIERS}]);
    });

    test("a dragged splitter, a moved, a closed and a chosen tab and an added Scene view are back in the next run; a client's Game tab is not", async () => {
        const store = new MemorySaveDataStore();
        const first = await floatingDock(store);
        const nodes = first.world.entityManager.getComponent<UiDockState>(first.dock, UiDockState)!.nodes;
        const splitter = first.world.entityManager.getComponent<UiSplitState>(nodes.get(COLUMN_SPLIT)!, UiSplitState)!.handles[FIRST_GAP];
        const [splitX, splitY] = first.centreOf(splitter), defaultSizes = findDockSplit(editorAppDockLayout(), COLUMN_SPLIT)!.sizes;
        first.press(splitX, splitY);
        first.moveTo(splitX, splitY - DRAG_Y);
        first.settle();
        const storedWhileDragging = editorAppStorageOf(first.world).read(DOCK_LAYOUT_STORAGE_KEY);
        first.release(splitX, splitY - DRAG_Y);
        first.project.ui.addPanelBeside("history", "inspector");
        first.project.ui.closePanel("assets");
        first.project.ui.showPanel("console");
        first.project.ui.addPanelBeside("scene:2", "game");
        first.settle();
        const left = first.layout;
        first.project.ui.addPanelBeside("client:1", "game");
        first.settle();
        expect([storedWhileDragging, findDockSplit(left, COLUMN_SPLIT)!.sizes[FIRST_GAP] < defaultSizes[FIRST_GAP]]).toEqual([null, true]);
        await first.world.resources.get(SaveData).flush();
        const next = await floatingDock(store);
        expect(isDockPanelOpen(next.layout, "assets")).toBe(false);
        expect(next.layout).toEqual(left);
        next.project.ui.resetLayout();
        next.settle();
        await next.world.resources.get(SaveData).flush();
        expect((await floatingDock(store)).layout).toEqual(editorAppDockLayout());
    });
});
