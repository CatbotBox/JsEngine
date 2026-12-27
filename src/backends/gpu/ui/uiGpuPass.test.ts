import {describe, expect, test} from "../../../engine/testing/harness";
import type {Entity} from "../../../engine/core";
import {Color} from "../../../engine/rendering/color";
import {SpriteImage} from "../../../engine/rendering/2d/spriteImage";
import {FrameRedraw} from "../../../engine/rendering/frameRedraw";
import {CHANNEL_MAX} from "../../../engine/rendering/packedRgb";
import {RenderCameraOverride} from "../../../engine/rendering/renderCameraOverride";
import {TextColor} from "../../../engine/rendering/textColor";
import {resolveTextColorRgb} from "../../../engine/rendering/textColorPalette";
import {UI_BUTTON_SYSTEMS, UI_INPUT_SYSTEMS, UI_TOGGLE_SYSTEMS, UiButton, UiButtonTheme, UiText, UiToggle} from "../../../engine/ui";
import {boxPaintOf, installUiBoxPaint} from "../../../engine/ui/boxPaint";
import {SnappedUiRect} from "../../../engine/ui/node/uiSnapping";
import {createSystems} from "../../../engine/core";
import {createLinesScene} from "../../../engine/testing/uiLinesScene";
import {componentOf, fixedSize, labelled} from "../../../engine/testing/uiTestRig";
import {createTextPanel, offsetBy, pictureOf} from "../../../engine/testing/uiWidgetScenes";
import {createWorldViewScene, RecordingWorldViewSource} from "../../../engine/testing/worldViewScene";
import {PixelFramebuffer} from "../../pixels/pixelFramebuffer";
import {PIXELS_UI_TOGGLE_PASSES} from "../../pixels/pixelsUiTogglePasses";
import {tileMarksOf} from "../../pixels/testing/pixelFrames";
import {PIXELS_UI_LINES_PASSES} from "../../pixels/uiLinesPixelPassSystem";
import {GpuFrame, UI_PASS_LABEL} from "../gpuFrame";
import {GPU_BUFFER_USAGE, GPU_TEXTURE_USAGE} from "../gpuTypes";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "../testing/fakeGpuDevice";
import type {FakeGpuBuffer, FakeGpuTexture, FakeGpuTextureView, FakeRenderPass} from "../testing/fakeGpuDevice";
import {GpuUiScene} from "../testing/gpuUiScene";
import {bitmapWorldViewFrame} from "../testing/uiGpuWorldViews";
import {decodedRgbOf} from "../testing/uiGpuReferenceRaster";
import {GPU_UI_WORLD_VIEW_PASSES} from "../uiWorldViewGpuPassSystem";
import {UI_GPU_ALPHA_BLENDING, UI_GPU_BIND_GROUP, UI_GPU_DRAW_NAME, UI_GPU_GLYPH_ATLAS_BINDING, UI_GPU_QUAD_VERTICES, UI_GPU_TEXTURE_BIND_GROUP, UI_GPU_TEXTURE_NAME} from "./shaders/uiGpuDrawShader";
import {UI_GLYPH_ATLAS_FIRST_SIDE_PX, UiGlyphAtlas} from "./uiGlyphAtlas";
import {UiGpuBatches} from "./uiGpuBatches";
import {UI_GLYPH_ATLAS_FORMAT, UiGpuDrawing} from "./uiGpuDrawing";
import {UI_GPU_FILL, UI_GPU_GLYPH, UI_GPU_IMAGE, UI_GPU_INSTANCE_BYTES, UI_GPU_LINE, UI_GPU_OUTLINE, UI_GPU_ROUNDED_FILL, uiGpuColorOf, UiGpuInstances} from "./uiGpuInstances";
import {GPU_UI_PASSES, UiGpuPassSystem} from "./uiGpuPassSystem";

const FIRST_VERTEX = 0;
const IDLE_FRAMES = 10;
const LINES_UNITS = {width: 20, height: 4};

function atlasTextures(device: FakeGpuDevice): FakeGpuTexture[] {
    return device.textures.filter(texture => texture.descriptor.label === UI_GPU_DRAW_NAME && texture.descriptor.format === UI_GLYPH_ATLAS_FORMAT);
}

function overlayPixelsDrawn(scene: GpuUiScene): number {
    return tileMarksOf(scene.world.resources.get(PixelFramebuffer), Color.BLACK).drawnTiles;
}

async function panelScene(skipsRepeatedFrames?: boolean): Promise<{scene: GpuUiScene, label: Entity}> {
    const scene = new GpuUiScene([...GPU_UI_PASSES, ...GPU_UI_WORLD_VIEW_PASSES], skipsRepeatedFrames);
    createTextPanel(scene.entityManager);
    const label = scene.entityManager.createEntity("label", [labelled("Hello")]);
    await scene.settle();
    return {scene, label};
}

describe("the gpu UI pass", () => {
    test("a frame draws its fills, borders and text in one instanced draw, the glyphs from one r8 atlas uploaded once, nothing in the CPU overlay, and an unchanged frame draws nothing", async () => {
        const {scene} = await panelScene(), {device} = scene;
        const [pipeline, ...otherPipelines] = device.pipelines.filter(({label}) => label === UI_GPU_DRAW_NAME);
        expect([otherPipelines.length, pipeline.primitive?.topology, [...pipeline.fragment!.targets]]).toEqual([0, "triangle-strip", [{format: "bgra8unorm", blend: UI_GPU_ALPHA_BLENDING}]]);
        const passes = scene.uiPasses(), last = passes.at(-1)!, instances = scene.drawnInstances();
        expect(new Set(instances.map(({kind}) => kind))).toEqual(new Set([UI_GPU_FILL, UI_GPU_OUTLINE, UI_GPU_GLYPH]));
        expect([last.callsOf("setBindGroup").map(call => call.args[0]), last.callsOf("draw").map(call => call.args), last.ended])
            .toEqual([[UI_GPU_BIND_GROUP, UI_GPU_TEXTURE_BIND_GROUP], [[UI_GPU_QUAD_VERTICES, instances.length, FIRST_VERTEX, 0]], true]);
        expect([...device.queue.writesTo(scene.uiBuffer(GPU_BUFFER_USAGE.UNIFORM)).at(-1)!.data as Float32Array]).toEqual([240, 160, 1, 1]);

        const [atlas, ...otherAtlases] = atlasTextures(device), writes = () => device.queue.textureWrites.filter(write => write.texture === atlas), uploads = writes();
        expect([otherAtlases.length, atlas.descriptor.size, atlas.descriptor.usage])
            .toEqual([0, {width: UI_GLYPH_ATLAS_FIRST_SIDE_PX, height: UI_GLYPH_ATLAS_FIRST_SIDE_PX}, GPU_TEXTURE_USAGE.TEXTURE_BINDING | GPU_TEXTURE_USAGE.COPY_DST]);
        const [bindGroup, ...otherBindGroups] = device.bindGroups.filter(({label}) => label === UI_GPU_DRAW_NAME);
        const bound = [...bindGroup.entries].find(entry => entry.binding === UI_GPU_GLYPH_ATLAS_BINDING)!.resource as unknown as FakeGpuTextureView;
        expect([otherBindGroups.length, bound.texture === atlas, uploads.length > 0]).toEqual([0, true, true]);
        expect(uploads.map(write => write.layout.bytesPerRow)).toEqual(uploads.map(write => (write.size as GPUExtent3DDict).width));
        expect(overlayPixelsDrawn(scene)).toBe(0);
        await scene.settle();
        expect([scene.uiPasses().length, writes().length]).toEqual([passes.length, uploads.length]);
    });

    test("box paint, images, checkboxes and lines are instances of the same draw in their batches' textures, uploaded once, and nothing of them is in the CPU overlay", async () => {
        const scene = new GpuUiScene([...GPU_UI_PASSES, ...PIXELS_UI_LINES_PASSES, ...PIXELS_UI_TOGGLE_PASSES]), {world, entityManager: em} = scene;
        installUiBoxPaint(world, []);
        createSystems(world, [...UI_INPUT_SYSTEMS, ...UI_BUTTON_SYSTEMS, ...UI_TOGGLE_SYSTEMS]);
        world.resources.insert(new UiButtonTheme());
        createLinesScene(em, LINES_UNITS, LINES_UNITS).line(1, 2, 10, 2, TextColor.RED);
        em.createEntity("box paint", [fixedSize(6, 2), offsetBy(1, 5), boxPaintOf({fillColor: TextColor.hex("#203040")})]);
        em.createEntity("image", [pictureOf(SpriteImage.solid(16, 16, Color.hex("#336699"))), offsetBy(10, 5)]);
        em.createEntity("toggle", [Object.assign(new UiToggle(), {on: true, look: "checkbox"}), Object.assign(new UiButton(), {border: "none", paddingX: 0}), labelled("Log"), offsetBy(1, 8)]);
        await scene.settle();
        const instances = scene.drawnInstances(), countOf = (kind: number) => instances.filter(instance => instance.kind === kind).length;
        expect([countOf(UI_GPU_LINE), countOf(UI_GPU_IMAGE), countOf(UI_GPU_GLYPH), countOf(UI_GPU_FILL) + countOf(UI_GPU_ROUNDED_FILL) > 0]).toEqual([1, 2, 3, true]);
        expect(decodedRgbOf(instances.find(({kind}) => kind === UI_GPU_LINE)!.color)).toBe(resolveTextColorRgb(TextColor.RED, Color.BLACK));
        const last = scene.uiPasses().at(-1)!, draws = last.callsOf("draw").map(call => call.args as number[]);
        expect(draws.map(([, , , first]) => first)).toEqual(draws.map((_, index) => draws.slice(0, index).reduce((sum, [, count]) => sum + count, 0)));
        expect(draws.reduce((sum, [, count]) => sum + count, 0)).toBe(instances.length);
        expect([last.callsOf("setBindGroup").filter(call => call.args[0] === UI_GPU_TEXTURE_BIND_GROUP).length, overlayPixelsDrawn(scene)]).toEqual([draws.length, 0]);
        scene.world.resources.getOrCreate(FrameRedraw).request();
        await scene.settle();
        expect(scene.device.queue.textureWrites.filter(write => write.texture.descriptor.label === UI_GPU_TEXTURE_NAME).length).toBe(2);
    });

    test("a target without the UI, a disabled pass and a removed one draw no UI, in the CPU overlay either, and removing the pass destroys its buffers", async () => {
        const {scene} = await panelScene(), {world, device} = scene;
        const uiPassesAfter = async (change: () => void) => {
            change();
            const before = scene.uiPasses().length, submitted = device.queue.submissions.length;
            world.resources.getOrCreate(FrameRedraw).request();
            await scene.settle();
            return [device.queue.submissions.length > submitted, scene.uiPasses().length - before, overlayPixelsDrawn(scene)];
        };
        const override = Object.assign(new RenderCameraOverride(scene.camera), {uiEnabled: false});
        expect(await uiPassesAfter(() => undefined)).toEqual([true, 1, 0]);
        expect(await uiPassesAfter(() => world.resources.insert(override))).toEqual([true, 0, 0]);
        world.resources.remove(RenderCameraOverride);
        expect(await uiPassesAfter(() => world.tryGetSystem(UiGpuPassSystem)!.enabled = false)).toEqual([true, 0, 0]);
        expect(await uiPassesAfter(() => world.tryGetSystem(UiGpuPassSystem)!.enabled = true)).toEqual([true, 1, 0]);
        expect(await uiPassesAfter(() => world.removeSystem(UiGpuPassSystem))).toEqual([true, 0, 0]);
        expect(device.buffers.filter(buffer => buffer.descriptor.label === UI_GPU_DRAW_NAME && !buffer.destroyed)).toEqual([]);
    });

    test("a canvas that keeps its presented frame presents nothing while the UI stays, leaving the world asleep, and one frame for changed text, a resize or a world view's new frame, which its source hears", async () => {
        for (const skipsRepeatedFrames of [false, true]) {
            const {scene, label} = await panelScene(skipsRepeatedFrames), {surface, world, entityManager: em} = scene;
            const drawnOver = async (change: () => void) => {
                const drawn = scene.uiPasses().length, repeats = surface.repeats;
                change();
                return [await scene.presentsOver(IDLE_FRAMES), scene.uiPasses().length - drawn, surface.repeats - repeats];
            };
            let wakes = 0;
            const wake = world.wake;
            world.wake = () => wakes++;
            expect([await drawnOver(() => undefined), wakes]).toEqual([[0, 0, IDLE_FRAMES], 0]);
            world.wake = wake;
            expect(await drawnOver(() => componentOf(em, label, UiText).text = "Changed")).toEqual([1, 1, IDLE_FRAMES - 1]);
            expect(await drawnOver(() => surface.resize(200, 120))).toEqual([1, 1, IDLE_FRAMES - 1]);
            expect([...scene.device.queue.writesTo(scene.uiBuffer(GPU_BUFFER_USAGE.UNIFORM)).at(-1)!.data as Float32Array]).toEqual([200, 120, 1, 1]);
            const source = new RecordingWorldViewSource();
            source.present(bitmapWorldViewFrame(40, 32));
            createWorldViewScene(em, source, {width: 10, height: 4}, {width: 12, height: 6});
            await scene.settle();
            const shown = source.framesShown;
            expect(await drawnOver(() => source.present(bitmapWorldViewFrame(48, 32)))).toEqual([1, 1, IDLE_FRAMES - 1]);
            expect(source.framesShown - shown).toBe(1);
        }
    });
});

describe("UiGpuDrawing", () => {
    function filled(count: number): UiGpuInstances {
        const instances = new UiGpuInstances(), clip = new SnappedUiRect().set(0, 0, 240, 160);
        for (let index = 0; index < count; index++) instances.pushFill(UI_GPU_FILL, index, index, index + 4, index + 4, clip, uiGpuColorOf(Color.hex("#336699"), CHANNEL_MAX), 0);
        return instances;
    }

    function drawingOnFakeDevice() {
        const device = new FakeGpuDevice(), canvas = new FakeCanvas(240, 160), drawing = new UiGpuDrawing(device), atlas = new UiGlyphAtlas();
        const frame = new GpuFrame(device, new FakeCanvasContext(canvas, "bgra8unorm"), canvas, "bgra8unorm");
        const draw = (instances: UiGpuInstances, batches: UiGpuBatches = new UiGpuBatches()): FakeRenderPass => {
            const pass = device.createCommandEncoder().beginRenderPass({label: UI_PASS_LABEL, colorAttachments: []});
            drawing.draw(pass, frame, instances, batches, atlas, 240, 160);
            return pass as unknown as FakeRenderPass;
        };
        return {device, drawing, draw};
    }

    function storageBuffers(device: FakeGpuDevice): FakeGpuBuffer[] {
        return device.buffers.filter(buffer => (buffer.descriptor.usage & GPU_BUFFER_USAGE.STORAGE) !== 0);
    }

    test("grows its instance buffer with the instances, destroying the old one and binding the new one, and disposing destroys everything", () => {
        const {device, drawing, draw} = drawingOnFakeDevice();
        const frameBindGroups = () => device.bindGroups.filter(({label}) => label === UI_GPU_DRAW_NAME);
        draw(filled(2));
        draw(filled(2));
        expect([storageBuffers(device).map(({size}) => size), frameBindGroups().length]).toEqual([[256 * UI_GPU_INSTANCE_BYTES], 1]);
        const grown = draw(filled(300)), [first, second] = storageBuffers(device);
        expect([first.destroyed, second.destroyed, second.size, device.queue.writesTo(second)[0].data.byteLength]).toEqual([true, false, 512 * UI_GPU_INSTANCE_BYTES, 300 * UI_GPU_INSTANCE_BYTES]);
        expect(grown.callsOf("setBindGroup")[0].args).toEqual([UI_GPU_BIND_GROUP, frameBindGroups()[1]]);
        drawing.dispose();
        expect([device.liveBuffers(), device.liveTextures()]).toEqual([[], []]);
    });

    test("draws each batch from its first instance, setting the texture group only when the batch's texture changes", () => {
        const {device, draw} = drawingOnFakeDevice(), image = SpriteImage.solid(4, 4, Color.hex("#336699")), other = SpriteImage.solid(4, 4, Color.hex("#996633")), batches = new UiGpuBatches();
        batches.bind(image, 0);
        batches.bind(other, 3);
        batches.bind(image, 5);
        const pass = draw(filled(6), batches), groups = pass.callsOf("setBindGroup").slice(1).map(call => call.args[1]);
        expect(pass.callsOf("draw").map(call => call.args)).toEqual([[UI_GPU_QUAD_VERTICES, 3, FIRST_VERTEX, 0], [UI_GPU_QUAD_VERTICES, 2, FIRST_VERTEX, 3], [UI_GPU_QUAD_VERTICES, 1, FIRST_VERTEX, 5]]);
        expect([groups.length, groups[0] === groups[2], groups[0] === groups[1]]).toEqual([3, true, false]);
        expect(device.textures.filter(texture => texture.descriptor.label === UI_GPU_TEXTURE_NAME).length).toBe(2);
    });
});
