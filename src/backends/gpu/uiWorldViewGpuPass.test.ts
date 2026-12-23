import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {createWorldViewScene, RecordingWorldViewSource} from "../../engine/testing/worldViewScene";
import {PixelFramebuffer} from "../pixels/pixelFramebuffer";
import {WORLD_VIEW_NAME} from "./gpuWorldViewTargets";
import {GpuUiScene} from "./testing/gpuUiScene";
import {bitmapWorldViewFrame} from "./testing/uiGpuWorldViews";
import {UI_GPU_TEXTURE_BIND_GROUP} from "./ui/shaders/uiGpuDrawShader";
import {UI_GPU_WORLD_VIEW} from "./ui/uiGpuInstances";
import {GPU_UI_PASSES, UiGpuPassSystem} from "./ui/uiGpuPassSystem";
import {GPU_UI_WORLD_VIEW_PASSES} from "./uiWorldViewGpuPassSystem";

const VIEW_PX = {width: 80, height: 64};
const DISABLED = false, ENABLED = true;

interface ShownView {
    readonly source: RecordingWorldViewSource;
    readonly panel: Entity;
}

function sceneOf(views: number): {scene: GpuUiScene, views: ShownView[]} {
    const scene = new GpuUiScene([...GPU_UI_PASSES, ...GPU_UI_WORLD_VIEW_PASSES]);
    return {scene, views: Array.from({length: views}, () => {
        const source = new RecordingWorldViewSource();
        source.present(bitmapWorldViewFrame(40, 32, 2));
        return {source, panel: createWorldViewScene(scene.entityManager, source, {width: 10, height: 4}, {width: 12, height: 6}).panel};
    })};
}

function viewsDrawn(scene: GpuUiScene): number {
    return scene.drawnInstances().filter(({kind}) => kind === UI_GPU_WORLD_VIEW).length;
}

describe("UiWorldView on the gpu backend", () => {
    test("the view's frame is an instance of the UI pass, its bitmap copied once into a texture of its size and again only for a new frame, and nothing is drawn into the overlay", async () => {
        const {scene, views: [{source}]} = sceneOf(1), copies = scene.device.queue.externalImageCopies;
        await scene.settle();
        expect([viewsDrawn(scene), source.shown, source.framesShown, scene.world.resources.get(PixelFramebuffer).depthAt(39, 31)]).toEqual([1, VIEW_PX, scene.uiPasses().length, Number.POSITIVE_INFINITY]);
        expect([copies.length, copies[0].texture.descriptor.size]).toEqual([1, {width: 80, height: 64}]);
        const textureGroup = () => scene.uiPasses().at(-1)!.callsOf("setBindGroup").findLast(call => call.args[0] === UI_GPU_TEXTURE_BIND_GROUP)!.args[1], bound = textureGroup();
        await scene.settle();
        expect(copies.length).toBe(1);
        source.present(bitmapWorldViewFrame(40, 32, 2));
        await scene.settle();
        expect([copies.length, copies[1].texture === copies[0].texture, textureGroup() === bound]).toEqual([2, true, true]);
    });

    test("a view no longer drawn is hidden and its texture destroyed while the others keep theirs, it is shown again once it is drawn, and removing the pass destroys them all", async () => {
        const {scene, views: [hidden, kept]} = sceneOf(2);
        await scene.settle();
        const textures = scene.device.textures.filter(({descriptor}) => descriptor.label === WORLD_VIEW_NAME);
        for (const [enabled, shown, drawn] of [[DISABLED, undefined, 1], [ENABLED, VIEW_PX, 2]] as const) {
            scene.entityManager.setEnabledState(hidden.panel, enabled);
            await scene.settle();
            expect([hidden.source.shown, kept.source.shown, viewsDrawn(scene)]).toEqual([shown, VIEW_PX, drawn]);
            expect(textures.map(({destroyed}) => destroyed).sort()).toEqual([false, true]);
        }
        scene.world.removeSystem(UiGpuPassSystem);
        expect(scene.device.liveTextures().filter(({descriptor}) => descriptor.label === WORLD_VIEW_NAME)).toEqual([]);
    });

    test("the last view hidden with nothing else drawn has its texture destroyed", async () => {
        const {scene, views: [{panel}]} = sceneOf(1);
        await scene.settle();
        const [texture] = scene.device.textures.filter(({descriptor}) => descriptor.label === WORLD_VIEW_NAME);
        scene.entityManager.setEnabledState(panel, DISABLED);
        await scene.settle();
        expect(texture.destroyed).toBe(true);
    });
});
