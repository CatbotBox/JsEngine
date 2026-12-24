import {describe, expect, test} from "../../engine/testing/harness";
import {HostedWorldFrames} from "../../engine/hostedWorlds/hostedWorldFrames";
import {pointerDown, pointerUp} from "../../engine/testing/inputEvents";
import {HostedWorldScene} from "../../engine/testing/hostedWorldScene";
import {PointerButton} from "../../engine/input/pointerButton";
import {Camera} from "../../engine/rendering/camera";
import {ScreenSize} from "../../engine/rendering/screenSize";
import {EntityQuery} from "../../engine/core";
import type {World} from "../../engine/core";
import {UiWorldView} from "../../engine/ui/node/uiWorldView";
import {HostedPixelPresenter} from "./hostedPixelPresenter";
import type {PixelFrame} from "./pixelFrame";
import {PixelScene} from "./testing/pixelScene";
import {PIXELS_UI_PASSES} from "./uiPixelPassSystem";
import {PIXELS_UI_WORLD_VIEW_PASSES} from "./uiWorldViewPixelPassSystem";

const SETTLE_FRAMES = 5;
const PAGE = {widthPx: 800, heightPx: 480};
const VIEW = {width: 80, height: 25};
const VIEW_PX = {width: 640, height: 400};

function screenOf(world: World): number[] {
    let screen: number[] = [];
    new EntityQuery(world, [Camera, ScreenSize]).stream({read: {size: ScreenSize}}).consume(({size}) => {
        screen = [size.x, size.y];
    });
    return screen;
}

async function shownScene(): Promise<{readonly page: PixelScene, readonly scene: HostedWorldScene}> {
    const page = new PixelScene({size: PAGE, passes: [...PIXELS_UI_PASSES, ...PIXELS_UI_WORLD_VIEW_PASSES]});
    const scene: HostedWorldScene = new HostedWorldScene(page.world, VIEW, {backends: {pixels: () => ({passes: PIXELS_UI_PASSES, start: () => scene.child.start("child")})}});
    await scene.frames(SETTLE_FRAMES);
    return {page, scene};
}

function rowsOf(frame: PixelFrame, widthPx: number, heightPx: number): number[] {
    const words = new Uint32Array(frame.rgba.buffer, frame.rgba.byteOffset, frame.widthPx * frame.heightPx);
    return Array.from({length: heightPx}, (_, y) => [...words.subarray(y * frame.widthPx, y * frame.widthPx + widthPx)]).flat();
}

describe("HostedWorldView on the pixels backend", () => {
    test("a view of 640x400 px is an 80x25 screen for its child, whose picture is on the page pixel for pixel", async () => {
        const {page, scene} = await shownScene();
        expect([scene.view.state, scene.view.frames.size, screenOf(scene.child.world)]).toEqual(["running", VIEW_PX, [VIEW.width, VIEW.height]]);
        const child = rowsOf(scene.view.frames.frame as PixelFrame, VIEW_PX.width, VIEW_PX.height);
        expect(new Set(child).size > 1).toBe(true);
        expect(rowsOf(page.frame(), VIEW_PX.width, VIEW_PX.height)).toEqual(child);
    });

    test("an enlarged view gives the child fewer pixels, and the pointer still lands where it points", async () => {
        const {page, scene} = await shownScene();
        page.entityManager.getComponent<UiWorldView>(scene.entity, UiWorldView)!.pixelScale = 2;
        await scene.frames(SETTLE_FRAMES);
        expect([scene.view.frames.size, screenOf(scene.child.world)]).toEqual([{width: 320, height: 200}, [40, 12.5]]);
        scene.child.takeEvents();
        await scene.frames(SETTLE_FRAMES, [pointerDown(PointerButton.Left, 40, 10), pointerUp(PointerButton.Left, 40, 10)]);
        expect(scene.child.takeEvents()).toEqual([pointerDown(PointerButton.Left, 20, 5), pointerUp(PointerButton.Left, 20, 5)]);
    });

    test("a child that changes every frame reuses the pictures the page is done with", async () => {
        const {scene} = await shownScene();
        const buffers = new Set<ArrayBufferLike>();
        for (let count = 0; count < 12; count++) {
            scene.child.show(`count ${count}`);
            await scene.frames(1);
            buffers.add((scene.view.frames.frame as PixelFrame).rgba.buffer);
        }
        expect(buffers.size).toBeLessThan(4);
    });

    test("a resting world keeps its picture and draws again only when it is asked, gets another size or goes on", async () => {
        const {page, scene} = await shownScene(), {view} = scene;
        const changesOver = async (frames: number): Promise<boolean> => {
            const before = view.frames.frameNumber;
            for (let frame = 0; frame < frames; frame++) {
                scene.child.show(`frame ${frame} after ${before}`);
                await scene.frames(1);
            }
            return view.frames.frameNumber > before;
        };
        view.rest();
        expect([await changesOver(SETTLE_FRAMES), await changesOver(SETTLE_FRAMES), view.resting]).toEqual([true, false, true]);
        view.drawAgain();
        expect([await changesOver(SETTLE_FRAMES), await changesOver(SETTLE_FRAMES)]).toEqual([true, false]);
        page.entityManager.getComponent<UiWorldView>(scene.entity, UiWorldView)!.pixelScale = 2;
        expect([await changesOver(SETTLE_FRAMES), await changesOver(SETTLE_FRAMES), view.frames.size.width]).toEqual([true, false, VIEW_PX.width / 2]);
        view.goOn();
        expect([await changesOver(SETTLE_FRAMES), await changesOver(SETTLE_FRAMES), view.resting]).toEqual([true, true, false]);
    });

    test("the presenter keeps its own copy of a frame", () => {
        const frames = new HostedWorldFrames(), presenter = new HostedPixelPresenter(frames);
        frames.show(1, 1);
        const rgba = new Uint8ClampedArray([1, 2, 3, 4]);
        presenter.present({widthPx: 1, heightPx: 1, rgba, pixelsPerScreenUnitX: 8, pixelsPerScreenUnitY: 16});
        rgba.fill(0);
        expect([[...(frames.frame as PixelFrame).rgba], frames.screenUnit, presenter.size()]).toEqual([[1, 2, 3, 4], {x: 8, y: 16}, {widthPx: 1, heightPx: 1}]);
    });
});
