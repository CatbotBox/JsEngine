import {beforeEach, describe, expect, test} from "../../engine/testing/harness";
import {EntityQuery, World} from "../../engine/core";
import {capturedConsole} from "../../engine/testing/consoleCapture";
import {HostedWorldView} from "../../engine/hostedWorlds/hostedWorldView";
import {HostedWorldScene} from "../../engine/testing/hostedWorldScene";
import {FOCUS_LOST, keyDown, keyUp, pointerDown, pointerMove, pointerUp} from "../../engine/testing/inputEvents";
import {Key} from "../../engine/input/key";
import {PointerButton} from "../../engine/input/pointerButton";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {TextColor} from "../../engine/rendering/textColor";
import {createOverlay} from "../../engine/testing/worldViewScene";
import {UiFocus} from "../../engine/ui/input/uiFocus";
import {UiWorldView} from "../../engine/ui/node/uiWorldView";
import type {CellFrame} from "./cellFrame";
import {CellScene, screenArea} from "./testing/cellScene";
import {CELLS_UI_PASSES} from "./uiCellPassSystem";
import {CELLS_UI_WORLD_VIEW_PASSES} from "./uiWorldViewCellPassSystem";

const VIEW = {width: 12, height: 3};
const SETTLE_FRAMES = 5;
const NOTHING_OPEN = 0;

let screen: CellScene;
let scene: HostedWorldScene;

function shownRow(): string {
    return screenArea(screen.frame(), 0, 0, VIEW.width, 1)[0].trim();
}

function childSize(): number[] {
    const {width, height} = scene.view.frames.size;
    return [width, height];
}

beforeEach(async () => {
    screen = new CellScene(40, 10, [], [...CELLS_UI_PASSES, ...CELLS_UI_WORLD_VIEW_PASSES]);
    scene = new HostedWorldScene(screen.world, VIEW, {backends: {cells: async () => ({passes: CELLS_UI_PASSES, start: () => scene.child.start("child")})}});
    await scene.frames(SETTLE_FRAMES);
});

describe("HostedWorldView on the cells backend", () => {
    test("draws the child's screen at the view's size, follows what it shows, and gives it a new size with the view", async () => {
        expect([scene.view.state, shownRow(), childSize()]).toEqual(["running", "child", [12, 3]]);
        scene.child.show("changed");
        await scene.frames(SETTLE_FRAMES);
        expect(shownRow()).toBe("changed");
        scene.resize({width: 4, height: 2});
        await scene.frames(SETTLE_FRAMES);
        expect([childSize(), shownRow()]).toEqual([[4, 2], "chan"]);
    });

    test("a child that needs more cells than the view has is drawn at that size and shown shrunk, and the pointer still hits", async () => {
        screen = new CellScene(40, 10, [], [...CELLS_UI_PASSES, ...CELLS_UI_WORLD_VIEW_PASSES]);
        scene = new HostedWorldScene(screen.world, VIEW, {leastCells: {width: 48, height: 6}, backends: {cells: async () => ({passes: CELLS_UI_PASSES, start: () => scene.child.start("child")})}});
        await scene.frames(SETTLE_FRAMES);
        const camera = new EntityQuery(scene.child.world, [ScreenSize]).firstEntity()!, {x, y} = scene.child.world.entityManager.getComponent<ScreenSize>(camera, ScreenSize)!;
        expect([childSize(), [x, y], shownRow()]).toEqual([[12, 3], [48, 12], "child"]);
        scene.child.takeEvents();
        await scene.frames(SETTLE_FRAMES, [pointerMove(3, 1)]);
        expect(scene.child.takeEvents()).toEqual([pointerMove(12, 4)]);
    });

    test("a view of another size gets a picture of that size, also when its world keeps the number of its cells", async () => {
        screen = new CellScene(40, 10, [], [...CELLS_UI_PASSES, ...CELLS_UI_WORLD_VIEW_PASSES]);
        scene = new HostedWorldScene(screen.world, VIEW, {leastCells: {width: 48, height: 12}, backends: {cells: async () => ({passes: CELLS_UI_PASSES, start: () => scene.child.start("child")})}});
        const shown = () => {
            const {width, height} = scene.view.frames.frame as CellFrame, screenSize = scene.child.world.entityManager.getComponent<ScreenSize>(new EntityQuery(scene.child.world, [ScreenSize]).firstEntity()!, ScreenSize)!;
            return {cells: [screenSize.x, screenSize.y], picture: [width, height], unit: scene.view.frames.screenUnit};
        };
        await scene.frames(SETTLE_FRAMES);
        expect(shown()).toEqual({cells: [48, 12], picture: [12, 3], unit: {x: 0.25, y: 0.25}});
        scene.resize({width: 24, height: 6});
        await scene.frames(SETTLE_FRAMES);
        expect([shown(), shownRow()]).toEqual([{cells: [48, 12], picture: [24, 6], unit: {x: 0.5, y: 0.5}}, "child"]);
    });

    test("a click focuses the view and reaches the child, then keys do; Escape gives the keyboard back", async () => {
        await scene.frames(1, [keyDown(Key.A), pointerDown(PointerButton.Left, 30, 5), pointerUp(PointerButton.Left, 30, 5)]);
        await scene.frames(SETTLE_FRAMES);
        expect(scene.child.takeEvents()).toEqual([]);
        await scene.frames(1, [pointerDown(PointerButton.Left, 3, 1), pointerMove(30, 8), pointerUp(PointerButton.Left, 30, 8)]);
        await scene.frames(SETTLE_FRAMES);
        expect(scene.child.takeEvents()).toEqual([pointerDown(PointerButton.Left, 3, 1), pointerMove(30, 8), pointerUp(PointerButton.Left, 30, 8), pointerMove(-1, -1)]);
        await scene.frames(1, [keyDown(Key.Space), keyUp(Key.Space), keyDown(Key.Left)]);
        await scene.frames(SETTLE_FRAMES);
        expect(scene.child.takeEvents()).toEqual([keyDown(Key.Space), keyUp(Key.Space), keyDown(Key.Left)]);
        await scene.frames(1, [keyDown(Key.Escape)]);
        await scene.frames(SETTLE_FRAMES);
        expect([scene.child.takeEvents(), screen.world.resources.get(UiFocus).focused === scene.entity]).toEqual([[keyUp(Key.Left), FOCUS_LOST], false]);
    });

    test("what lies over the view keeps the pointer, and a modal keeps the keyboard too", async () => {
        await scene.frames(SETTLE_FRAMES, [pointerDown(PointerButton.Left, 3, 1), pointerUp(PointerButton.Left, 3, 1)]);
        scene.child.takeEvents();
        const overlay = createOverlay(screen.entityManager, VIEW, TextColor.MAGENTA);
        await scene.frames(SETTLE_FRAMES);
        await scene.frames(SETTLE_FRAMES, [pointerMove(4, 1), keyDown(Key.A)]);
        expect(scene.child.takeEvents()).toEqual([pointerMove(-1, -1), keyDown(Key.A)]);
        screen.world.resources.get(UiFocus).trapWithin(overlay);
        await scene.frames(SETTLE_FRAMES, [pointerDown(PointerButton.Left, 4, 1), pointerUp(PointerButton.Left, 4, 1), keyDown(Key.B)]);
        expect(scene.child.takeEvents()).toEqual([keyUp(Key.A), FOCUS_LOST]);
    });

    test("an error in a tick of the child stops the child only, is told by the view, and the last frame stays", async () => {
        scene.child.failure = new Error("broken game");
        const {errors} = await capturedConsole(() => scene.frames(SETTLE_FRAMES));
        expect([scene.view.state, (scene.view.error as Error).message, shownRow(), errors.length]).toEqual(["failed", "broken game", "child", 1]);
        scene.view.close();
        expect([scene.view.state, scene.view.frames.frame]).toEqual(["closed", undefined]);
    });

    test("closing, by hand or with the entity, stops the child and lets go of its frames and listeners", async () => {
        const stops: unknown[] = [];
        scene.child.world.onStopped.add(({error}) => stops.push(error));
        const {frames} = scene.view;
        screen.entityManager.destroyEntity(scene.entity);
        await scene.frames(1);
        expect([scene.view.state, stops, frames.frame, frames.listenerCount]).toEqual(["closed", [undefined], undefined, NOTHING_OPEN]);
        scene.view.close();
        expect(stops.length).toBe(1);
    });

    test("removing only the view leaves an empty UiWorldView behind", async () => {
        scene.parent.entityManager.removeComponent(scene.entity, HostedWorldView);
        await scene.frames(SETTLE_FRAMES);
        expect([scene.view.state, screen.entityManager.getComponent<UiWorldView>(scene.entity, UiWorldView)!.source, shownRow()]).toEqual(["closed", undefined, ""]);
    });

    test("a view that cannot start its child says why", async () => {
        const parent = new World({platform: scene.child.platform});
        const messages: string[] = [];
        const {errors} = await capturedConsole(async () => {
            const views = [new HostedWorldScene(parent, VIEW, {backends: {}}), new HostedWorldScene(new CellScene(40, 10, [], CELLS_UI_WORLD_VIEW_PASSES).world, VIEW, {backends: {}})];
            for (const opened of views) {
                await opened.frames(1);
                messages.push(`${opened.view.state}: ${(opened.view.error as Error).message}`);
            }
        });
        expect([messages, errors.length]).toEqual([[
            "failed: this world draws no world views: its render passes have to include the ones of UiWorldView",
            "failed: the hosted world has no backend for cells, which this world renders with",
        ], 2]);
    });
});
