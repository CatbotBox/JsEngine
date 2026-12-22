import {beforeEach, describe, expect, test} from "../../testing/harness";
import {MemoryPlatform} from "../../testing/memoryPlatform";
import {componentOf, pointerAt, tapKey} from "../../testing/uiTestRig";
import {createSystems, NULL_ENTITY, World} from "../../core";
import type {Entity, EntityManager} from "../../core";
import {Input} from "../../input/input";
import {NO_MODIFIERS} from "../../input/inputEvent";
import type {InputEvent} from "../../input/inputEvent";
import {Key} from "../../input/key";
import {PointerButton} from "../../input/pointerButton";
import {Camera} from "../../rendering/camera";
import {ScreenSize} from "../../rendering/screenSize";
import {Parent} from "../../translation/parent";
import {placeDock} from "./dockGeometry";
import type {DockRect, DockSize} from "./dockGeometry";
import {dockLayoutOf, dockSplit, dockStack, findDockSplit, movePanel, openPanel, stackOfPanel} from "./dockLayout";
import type {DockLayout, DockNode} from "./dockLayout";
import {UiDock} from "./uiDock";
import {UI_TAB_STRIP_ROWS} from "./uiDockBuilder";
import {UiDockPanels} from "./uiDockPanels";
import type {UiDockPanelSource} from "./uiDockPanels";
import {NO_MAXIMIZED_STACK, UiDockState} from "./uiDockState";
import {UI_DOCK_SYSTEMS} from "./uiDockSystem";
import {DEFAULT_DOCK_PANEL_MINIMUM_HEIGHT, DEFAULT_DOCK_PANEL_MINIMUM_WIDTH} from "./uiDockTheme";
import {UI_DRAG_DROP_SYSTEMS} from "../input/uiDragDropSystem";
import {UiDraggable} from "../input/uiDraggable";
import {UI_DRAW_TEXT, UiDrawList} from "../node/uiDrawList";
import {UiDrawListSystem} from "../node/uiDrawListSystem";
import {UiEvents} from "../input/uiEvents";
import {UI_INPUT_SYSTEMS} from "../input/uiInputSystems";
import {UiRect} from "../node/uiRect";
import {UiSize} from "../node/uiSize";
import {UI_SPLIT_SYSTEMS} from "./uiSplitSystem";
import {UiTabs} from "./uiTabs";
import {UiTabsState} from "./uiTabsState";
import {UI_TABS_SYSTEMS} from "./uiTabsSystem";
import {UiText} from "../node/uiText";
import {NOT_IN_TREE, UiTreeIndex} from "../node/uiTreeIndex";

const SCREEN_WIDTH = 61;
const SCREEN_HEIGHT = 20;
const SHORT_MS = 16;
const SETTLE_FRAMES = 4;
const SPLITTER = 1;
const CELL_CENTRE = 0.5;
const EDGE_ROWS_UP = 4;
const PANELS = ["a", "b", "c"];

function drawnTexts(list: UiDrawList): string[] {
    const texts: string[] = [];
    for (let command = 0; command < list.count; command++) {
        if (list.kinds[command] !== UI_DRAW_TEXT) continue;
        const start = list.glyphStarts[command];
        texts.push(String.fromCodePoint(...Array.from(list.glyphs.subarray(start, start + list.glyphCounts[command]))));
    }
    return texts;
}

function shape(node: DockNode | undefined): string {
    if (node === undefined) return "-";
    if (node.kind === "stack") return `[${node.panels.map(panel => panel === node.active ? `*${panel}` : panel).join(",")}]`;
    return `${node.axis}(${node.children.map(shape).join(" ")})`;
}

function sampleLayout(): DockLayout {
    return dockLayoutOf<string>(dockSplit("split-1", "row", [dockStack("stack-2", ["a", "b"]), dockStack("stack-3", ["c"])], [0.5, 0.5]));
}

class Panels implements UiDockPanelSource {
    public constructor(private readonly _dock: () => Entity, private readonly _contents: ReadonlyMap<string, Entity>) {
    }

    public panelsDockOf(dock: Entity): boolean {
        return dock === this._dock();
    }

    public contentOf(_dock: Entity, panel: string): Entity {
        return this._contents.get(panel) ?? NULL_ENTITY;
    }

    public titleOf(_dock: Entity, panel: string): string {
        return panel.toUpperCase();
    }
}

describe("UiDock", () => {
    let world: World;
    let entityManager: EntityManager;
    let input: Input;
    let dock: Entity;
    let contents: Map<string, Entity>;

    function frame(...events: readonly InputEvent[]): string[] {
        for (const event of events) input.enqueue(event);
        world.step(SHORT_MS);
        return world.resources.get(UiEvents).of("change").filter(event => event.target === dock).map(() => "dock change");
    }

    function settle(...events: readonly InputEvent[]): string[] {
        const reported = frame(...events);
        for (let i = 1; i < SETTLE_FRAMES; i++) frame();
        return reported;
    }

    function layout(): DockLayout {
        return componentOf(entityManager, dock, UiDock).layout;
    }

    function stateOf(): UiDockState {
        return componentOf(entityManager, dock, UiDockState);
    }

    function nodeEntity(id: string): Entity {
        const entity = stateOf().nodes.get(id);
        if (entity === undefined) throw new Error(`no entity for ${id}`);
        return entity;
    }

    function rectOf(entity: Entity): DockRect {
        const rect = componentOf(entityManager, entity, UiRect);
        return {left: rect.x, top: rect.y, width: rect.width, height: rect.height};
    }

    function parentOf(entity: Entity): Entity {
        const parent = entityManager.getComponent<Parent>(entity, Parent);
        if (parent === undefined) throw new Error(`entity ${entity} has no parent`);
        return parent.entity;
    }

    function titleOf(stackId: string, index: number): Entity {
        return componentOf(entityManager, nodeEntity(stackId), UiTabsState).titles[index];
    }

    function centreOf(entity: Entity): [number, number] {
        const rect = rectOf(entity);
        return [rect.left + rect.width / 2, rect.top + rect.height / 2];
    }

    function drawnContents(): string[] {
        return drawnTexts(world.resources.get(UiDrawList)).filter(text => text.endsWith(" content")).sort();
    }

    function laidOut(entity: Entity): boolean {
        return world.resources.get(UiTreeIndex).indexOf(entity) !== NOT_IN_TREE;
    }

    function doubleClick(x: number, y: number): InputEvent[] {
        return [pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y), pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y)];
    }

    function minimumOf(): DockSize {
        return {width: DEFAULT_DOCK_PANEL_MINIMUM_WIDTH, height: DEFAULT_DOCK_PANEL_MINIMUM_HEIGHT + UI_TAB_STRIP_ROWS};
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_SPLIT_SYSTEMS, ...UI_TABS_SYSTEMS, ...UI_DRAG_DROP_SYSTEMS, ...UI_DOCK_SYSTEMS, UiDrawListSystem]);
        entityManager = world.entityManager;
        input = world.resources.getOrCreate(Input);
        const camera = entityManager.createEntity("camera", [new Camera()]);
        const screenSize = componentOf(entityManager, camera, ScreenSize);
        screenSize.x = SCREEN_WIDTH;
        screenSize.y = SCREEN_HEIGHT;
        dock = entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: sampleLayout()})]);
        contents = new Map(PANELS.map(panel => [panel, entityManager.createEntity(`content ${panel}`, [
            Object.assign(new UiText(), {text: `${panel} content`}),
            Object.assign(new UiSize(), {widthMode: "fill", heightMode: "fill"}),
            new Parent(dock),
        ])]));
        world.resources.getOrCreate(UiDockPanels).add(new Panels(() => dock, contents));
        settle();
    });

    test("the layout becomes splits and tabs, each open panel's content sits in its stack's page, placed like placeDock places it", () => {
        expect(stateOf().built).toBe(layout());
        const tabs = componentOf(entityManager, nodeEntity("stack-2"), UiTabs);
        expect([tabs.titles, tabs.active, tabs.closable]).toEqual([["A", "B"], 0, true]);
        const pageA = stateOf().pages.get("a")!, pageB = stateOf().pages.get("b")!;
        expect([parentOf(contents.get("a")!), parentOf(pageA), parentOf(nodeEntity("stack-2")), parentOf(nodeEntity("split-1"))]).toEqual([pageA, nodeEntity("stack-2"), nodeEntity("split-1"), dock]);
        expect([entityManager.isEnabled(pageA), entityManager.isEnabled(pageB)]).toEqual([true, false]);
        const placement = placeDock(layout().root, {left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT}, minimumOf, SPLITTER);
        expect([rectOf(nodeEntity("stack-2")), rectOf(nodeEntity("stack-3"))]).toEqual([placement.stacks.get("stack-2"), placement.stacks.get("stack-3")]);
        expect(rectOf(contents.get("c")!)).toEqual({left: 31, top: 1, width: 30, height: SCREEN_HEIGHT - 1});
        expect(entityManager.hasComponent(titleOf("stack-2", 1), UiDraggable)).toBe(true);
    });

    test("clicking a tab activates its panel in the layout, reports a change on the dock and shows the panel's content", () => {
        const [x, y] = centreOf(titleOf("stack-2", 1));
        expect(settle(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y))).toEqual(["dock change"]);
        expect(shape(layout().root)).toBe("row([a,*b] [*c])");
        expect([entityManager.isEnabled(stateOf().pages.get("a")!), entityManager.isEnabled(stateOf().pages.get("b")!)]).toEqual([false, true]);
    });

    test("closing a tab parks its content disabled under the dock, and opening the panel again puts it back", () => {
        const [x, y] = centreOf(titleOf("stack-2", 0));
        expect(settle(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y, PointerButton.Middle), pointerAt("pointerUp", x, y, PointerButton.Middle))).toEqual(["dock change"]);
        expect(shape(layout().root)).toBe("row([*b] [*c])");
        const pageA = stateOf().pages.get("a")!;
        expect([parentOf(pageA), entityManager.isEnabled(pageA), parentOf(contents.get("a")!), entityManager.exists(contents.get("a")!)]).toEqual([dock, false, pageA, true]);
        expect(componentOf(entityManager, nodeEntity("stack-2"), UiTabs).titles).toEqual(["B"]);
        componentOf(entityManager, dock, UiDock).layout = openPanel(layout(), "a");
        settle();
        expect(shape(layout().root)).toBe("row([*a,b] [*c])");
        expect([parentOf(pageA), entityManager.isEnabled(pageA)]).toEqual([nodeEntity("stack-2"), true]);
    });

    test("closing a stack's last tab removes its stack and split entities and the other stack fills the dock", () => {
        const stack3 = nodeEntity("stack-3"), split1 = nodeEntity("split-1");
        const strip3 = componentOf(entityManager, stack3, UiTabsState).strip;
        const [x, y] = centreOf(titleOf("stack-3", 0));
        settle(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y, PointerButton.Middle), pointerAt("pointerUp", x, y, PointerButton.Middle));
        expect(shape(layout().root)).toBe("[*a,b]");
        expect([entityManager.exists(stack3), entityManager.exists(split1), entityManager.exists(strip3)]).toEqual([false, false, false]);
        expect(rectOf(nodeEntity("stack-2"))).toEqual({left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
        expect(parentOf(nodeEntity("stack-2"))).toBe(dock);
    });

    test("a new layout object rebuilds in place: kept nodes keep their entities and their titles follow the panels", () => {
        const stack2 = nodeEntity("stack-2"), pageC = stateOf().pages.get("c")!;
        componentOf(entityManager, dock, UiDock).layout = movePanel(layout(), "c", {stack: "stack-2", index: 1});
        settle();
        expect(shape(layout().root)).toBe("[a,*c,b]");
        expect([nodeEntity("stack-2"), stateOf().pages.get("c"), parentOf(pageC), stateOf().nodes.has("stack-3")]).toEqual([stack2, pageC, stack2, false]);
        expect(componentOf(entityManager, stack2, UiTabs).titles).toEqual(["A", "C", "B"]);
        expect(componentOf(entityManager, stack2, UiTabsState).titles.map(title => componentOf(entityManager, title, UiText).text)).toEqual(["A", "C", "B"]);
    });

    test("dragging the splitter resizes the split in the layout", () => {
        const gapX = rectOf(nodeEntity("stack-2")).width + CELL_CENTRE, y = SCREEN_HEIGHT / 2;
        frame(pointerAt("pointerMove", gapX, y), pointerAt("pointerDown", gapX, y));
        expect(frame(pointerAt("pointerMove", gapX + 10, y))).toEqual(["dock change"]);
        settle(pointerAt("pointerUp", gapX + 10, y));
        expect(findDockSplit(layout(), "split-1")!.sizes.map(size => Math.round(size * (SCREEN_WIDTH - SPLITTER)))).toEqual([40, 20]);
        expect(rectOf(nodeEntity("stack-2")).width).toBe(40);
    });

    test("dragging a tab shows where it would dock and dropping it near a stack's edge splits that stack", () => {
        const [x, y] = centreOf(titleOf("stack-2", 1));
        const stack3 = rectOf(nodeEntity("stack-3"));
        const edgeY = stack3.top + stack3.height - EDGE_ROWS_UP + CELL_CENTRE, middleX = stack3.left + stack3.width / 2;
        frame(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y));
        frame(pointerAt("pointerMove", middleX, edgeY));
        frame(pointerAt("pointerMove", middleX, edgeY));
        const preview = stateOf().preview;
        expect(stateOf().drop?.target).toEqual({stack: "stack-3", edge: "bottom"});
        expect([entityManager.isEnabled(preview), rectOf(preview)]).toEqual([true, {left: stack3.left, top: stack3.top + stack3.height / 2, width: stack3.width, height: stack3.height / 2}]);
        expect(settle(pointerAt("pointerUp", middleX, edgeY))).toEqual(["dock change"]);
        expect(shape(layout().root)).toBe("row([*a] column([*c] [*b]))");
        expect([entityManager.isEnabled(preview), parentOf(contents.get("b")!)]).toEqual([false, stateOf().pages.get("b")]);
        const stackOfB = nodeEntity(stackOfPanel(layout(), "b")!.id);
        expect(parentOf(stateOf().pages.get("b")!)).toBe(stackOfB);
        expect(rectOf(stackOfB).top).toBeGreaterThan(stack3.top);
    });

    test("Esc cancels a tab drag without changing the layout", () => {
        const before = layout();
        const [x, y] = centreOf(titleOf("stack-2", 1));
        frame(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y));
        frame(pointerAt("pointerMove", x + 20, y + 5));
        frame(pointerAt("pointerMove", x + 20, y + 5));
        expect(stateOf().drop).toBeDefined();
        frame(...tapKey(Key.Escape));
        settle(pointerAt("pointerUp", x + 20, y + 5));
        expect([layout(), stateOf().drop, entityManager.isEnabled(stateOf().preview)]).toEqual([before, undefined, false]);
    });

    test("a tab click, a close, a layout set by the app and a drop are laid out and drawn in the frame they happen", () => {
        const [x, y] = centreOf(titleOf("stack-2", 1));
        frame(pointerAt("pointerMove", x, y), pointerAt("pointerDown", x, y), pointerAt("pointerUp", x, y));
        expect(drawnContents()).toEqual(["b content", "c content"]);
        const [closeX, closeY] = centreOf(titleOf("stack-3", 0));
        frame(pointerAt("pointerMove", closeX, closeY), pointerAt("pointerDown", closeX, closeY, PointerButton.Middle), pointerAt("pointerUp", closeX, closeY, PointerButton.Middle));
        expect([drawnContents(), rectOf(nodeEntity("stack-2"))]).toEqual([["b content"], {left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT}]);
        componentOf(entityManager, dock, UiDock).layout = openPanel(layout(), "c", [{rootEdge: "right"}]);
        frame();
        const stackOfC = nodeEntity(stackOfPanel(layout(), "c")!.id);
        const placement = placeDock(layout().root, {left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT}, minimumOf, SPLITTER);
        expect([drawnContents(), laidOut(titleOf(stackOfPanel(layout(), "c")!.id, 0)), rectOf(stackOfC)])
            .toEqual([["b content", "c content"], true, placement.stacks.get(stackOfPanel(layout(), "c")!.id)]);
        const [tabX, tabY] = centreOf(titleOf("stack-2", 1));
        const stackC = rectOf(stackOfC);
        const edgeY = stackC.top + stackC.height - EDGE_ROWS_UP + CELL_CENTRE, middleX = stackC.left + stackC.width / 2;
        frame(pointerAt("pointerMove", tabX, tabY), pointerAt("pointerDown", tabX, tabY));
        frame(pointerAt("pointerMove", middleX, edgeY));
        expect(frame(pointerAt("pointerUp", middleX, edgeY))).toEqual(["dock change"]);
        expect([shape(layout().root), drawnContents(), rectOf(contents.get("b")!).top > stackC.top]).toEqual(["row([*a] column([*c] [*b]))", ["a content", "b content", "c content"], true]);
    });

    test("the keyboard resizes a dock split through its gap handle and the layout records it", () => {
        frame();
        expect(frame(...tapKey(Key.Tab))).toEqual([]);
        expect(frame(...tapKey(Key.Right, {...NO_MODIFIERS, shift: true}))).toEqual(["dock change"]);
        expect(findDockSplit(layout(), "split-1")!.sizes.map(size => Math.round(size * (SCREEN_WIDTH - SPLITTER)))).toEqual([40, 20]);
        expect(rectOf(nodeEntity("stack-2")).width).toBe(40);
        frame(...tapKey(Key.End));
        expect(rectOf(nodeEntity("stack-3")).width).toBe(DEFAULT_DOCK_PANEL_MINIMUM_WIDTH);
    });

    test("double-clicking a tab maximises its stack over the dock in that frame, and again restores the layout", () => {
        const before = [rectOf(nodeEntity("stack-2")), rectOf(nodeEntity("stack-3"))];
        const [x, y] = centreOf(titleOf("stack-3", 0));
        expect(frame(...doubleClick(x, y))).toEqual(["dock change"]);
        expect(componentOf(entityManager, dock, UiDock).maximized).toBe("stack-3");
        expect([rectOf(nodeEntity("stack-3")), laidOut(nodeEntity("stack-2")), drawnContents()]).toEqual([{left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT}, false, ["c content"]]);
        expect(shape(layout().root)).toBe("row([*a,b] [*c])");
        const [maximizedX, maximizedY] = centreOf(titleOf("stack-3", 0));
        expect(frame(...doubleClick(maximizedX, maximizedY))).toEqual(["dock change"]);
        expect(componentOf(entityManager, dock, UiDock).maximized).toBe(NO_MAXIMIZED_STACK);
        expect([rectOf(nodeEntity("stack-2")), rectOf(nodeEntity("stack-3"))]).toEqual(before);
        expect(drawnContents()).toEqual(["a content", "c content"]);
    });

    test("closing the maximised stack's last tab ends the maximise and the rest of the layout shows", () => {
        const [x, y] = centreOf(titleOf("stack-3", 0));
        frame(...doubleClick(x, y));
        const [closeX, closeY] = centreOf(titleOf("stack-3", 0));
        frame(pointerAt("pointerMove", closeX, closeY), pointerAt("pointerDown", closeX, closeY, PointerButton.Middle), pointerAt("pointerUp", closeX, closeY, PointerButton.Middle));
        expect([componentOf(entityManager, dock, UiDock).maximized, shape(layout().root), drawnContents()]).toEqual([NO_MAXIMIZED_STACK, "[*a,b]", ["a content"]]);
        expect(rectOf(nodeEntity("stack-2"))).toEqual({left: 0, top: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT});
    });
});
