import {describe, expect, test} from "../../engine/testing/harness";
import {World} from "../../engine/core";
import {Camera} from "../../engine/rendering/camera";
import {HostedWorldScene} from "../../engine/testing/hostedWorldScene";
import {MemoryPlatform} from "../../engine/testing/memoryPlatform";
import {MemoryPixelPresenter} from "../pixels/memoryPixelPresenter";
import {installGpuBackend, replaceGpuPresentation} from "./gpuBackend";
import type {GpuPresentation} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuFrame} from "./gpuFrame";
import {repeatedFrameSkipping} from "./gpuRepeatedFrames";
import {SHARED_TEXTURE_LABEL} from "./gpuTextureSurface";
import type {GpuTextureSurface} from "./gpuTextureSurface";
import type {GpuDrawnPicture, GpuWorldViewFrame} from "./gpuWorldViewFrame";
import {HostedGpuWorlds} from "./hostedGpuWorlds";
import {FakeCanvas, FakeCanvasContext, FakeGpuDevice} from "./testing/fakeGpuDevice";
import type {FakeCommandBuffer, FakeGpuTexture, FakeRenderPass} from "./testing/fakeGpuDevice";
import {consoleRecorderPerTest} from "./testing/consoleRecording";
import {GPU_UI_PASSES} from "./ui/uiGpuPassSystem";
import {GPU_UI_WORLD_VIEW_PASSES} from "./uiWorldViewGpuPassSystem";

const FORMAT: GPUTextureFormat = "bgra8unorm";
const PAGE = {widthPx: 800, heightPx: 480};
const VIEW = {width: 80, height: 25};
const SETTLE_FRAMES = 5;
const RESIZES = 6;
const SKIPS_REPEATS = "skipsRepeats";
const DRAWS_EVERY_FRAME = "drawsEveryFrame";

const recordConsole = consoleRecorderPerTest();

function ignore(): void {
}

interface BoundView {
    readonly texture?: FakeGpuTexture;
}

function boundTextures(pass: FakeRenderPass): readonly FakeGpuTexture[] {
    const groups = pass.callsOf("setBindGroup").map(({args}) => args[1] as GPUBindGroupDescriptor);
    return groups.flatMap(({entries}) => [...entries].flatMap(({resource}) => (resource as BoundView).texture ?? []));
}

function drawnTextures(pass: FakeRenderPass): readonly FakeGpuTexture[] {
    return [...pass.descriptor.colorAttachments].map(attachment => (attachment!.view as unknown as BoundView).texture!);
}

function isShared({descriptor}: FakeGpuTexture): boolean {
    return descriptor.label === SHARED_TEXTURE_LABEL;
}

class CheckedDevice extends FakeGpuDevice {
    public destroyedUses = 0;

    public constructor() {
        super();
        const submit = this.queue.submit.bind(this.queue);
        this.queue.submit = commandBuffers => {
            const passes = ([...commandBuffers] as unknown as FakeCommandBuffer[]).flatMap(buffer => [...buffer.passes]);
            this.destroyedUses += passes.flatMap(pass => [...boundTextures(pass), ...drawnTextures(pass)]).filter(({destroyed}) => destroyed).length;
            return submit(commandBuffers);
        };
    }

    public liveShared(): readonly FakeGpuTexture[] {
        return this.liveTextures().filter(isShared);
    }

    public submissionsWith(texturesOf: (pass: FakeRenderPass) => readonly FakeGpuTexture[]): readonly number[] {
        return this.queue.submissions.flatMap((buffers, index) => buffers.some(({passes}) => passes.some(pass => texturesOf(pass).some(isShared))) ? [index] : []);
    }
}

class GpuPage {
    public readonly world = new World({platform: new MemoryPlatform()});
    public device = new CheckedDevice();

    public constructor(private readonly skipsRepeats: typeof SKIPS_REPEATS | typeof DRAWS_EVERY_FRAME) {
        const {device, presenter} = this.presentation();
        installGpuBackend(this.world, device, presenter, [...GPU_UI_PASSES, ...GPU_UI_WORLD_VIEW_PASSES]);
        this.world.entityManager.createEntity("camera", [new Camera()]);
    }

    public loseDevice(): void {
        this.device = new CheckedDevice();
        replaceGpuPresentation(this.world, () => this.presentation());
    }

    private presentation(): GpuPresentation {
        const canvas = new FakeCanvas(), context = new FakeCanvasContext(canvas, FORMAT);
        const skipping = this.skipsRepeats === SKIPS_REPEATS ? repeatedFrameSkipping(this.device) : undefined, gpu = skipping?.device ?? this.device;
        const device = new GpuDeviceResource(gpu, new GpuFrame(gpu, context, canvas, FORMAT, ignore, skipping?.frameRepeats()), undefined, target => {
            const drawn = target as GpuTextureSurface;
            return new GpuFrame(gpu, drawn, drawn, FORMAT, () => drawn.dispose(), skipping?.frameRepeats());
        });
        return {device, presenter: new GpuCanvasPixelPresenter(new MemoryPixelPresenter(PAGE), device, ignore)};
    }
}

async function shownScene(skipsRepeats: typeof SKIPS_REPEATS | typeof DRAWS_EVERY_FRAME = DRAWS_EVERY_FRAME): Promise<{readonly page: GpuPage, readonly scene: HostedWorldScene}> {
    recordConsole();
    const page = new GpuPage(skipsRepeats);
    const scene: HostedWorldScene = new HostedWorldScene(page.world, VIEW, {backends: {gpu: () => ({passes: GPU_UI_PASSES, start: () => scene.child.start("child")})}});
    await framesOn(page, scene, SETTLE_FRAMES);
    return {page, scene};
}

async function framesOn(page: GpuPage, scene: HostedWorldScene, count: number): Promise<void> {
    for (let frame = 0; frame < count; frame++) {
        await scene.frames(1);
        page.device.queue.completeSubmittedWork();
        await scene.frames(1);
    }
}

function shownTexture({view}: HostedWorldScene): FakeGpuTexture {
    return ((view.frames.frame as GpuWorldViewFrame).bitmap as GpuDrawnPicture).texture as unknown as FakeGpuTexture;
}

describe("HostedWorldView on the gpu backend", () => {
    test("the child draws into a texture on the page's device, in the page's format and the view's size, and the page shows it without a copy", async () => {
        const {page, scene} = await shownScene(), {widthPx, heightPx} = scene.view.frames.frame as GpuWorldViewFrame, {format, size} = shownTexture(scene).descriptor;
        expect([scene.view.state, scene.view.error, widthPx, heightPx, size, format]).toEqual(["running", undefined, 640, 400, {width: 640, height: 400}, FORMAT]);
        expect(GpuDeviceResource.deviceOf(scene.child.world).device).toBe(GpuDeviceResource.deviceOf(page.world).device);
        const {queue} = page.device, shown = page.device.submittedPasses.flatMap(boundTextures).filter(isShared);
        expect([shown.at(-1) === shownTexture(scene), queue.externalImageCopies.length, page.device.liveShared().length, page.device.destroyedUses]).toEqual([true, 0, 1, 0]);
    });

    test("a page shows what its child drew with its next frame, submitted after the child's", async () => {
        const {page, scene} = await shownScene();
        page.device.queue.submissions.length = 0;
        scene.child.show("changed");
        const orders: unknown[] = [];
        for (let frame = 0; frame < 2; frame++) {
            await scene.frames(1);
            orders.push([page.device.submissionsWith(drawnTextures), page.device.submissionsWith(boundTextures)]);
        }
        expect(orders).toEqual([[[0], []], [[0], [1]]]);
    });

    test("a page that skips repeated frames draws again when only its child changed, and nothing is drawn when neither did", async () => {
        const {page, scene} = await shownScene(SKIPS_REPEATS), {submissions} = page.device.queue;
        submissions.length = 0;
        await framesOn(page, scene, SETTLE_FRAMES);
        expect(submissions.length).toBe(0);
        scene.child.show("changed");
        await framesOn(page, scene, SETTLE_FRAMES);
        expect([page.device.submissionsWith(drawnTextures), page.device.submissionsWith(boundTextures)]).toEqual([[0], [1]]);
    });

    test("a view that changes its size every frame shows only textures that still exist, and keeps one", async () => {
        const {page, scene} = await shownScene();
        for (let step = 1; step <= RESIZES; step++) {
            scene.resize({width: VIEW.width - step, height: VIEW.height - step});
            await scene.frames(1);
            page.device.queue.completeSubmittedWork();
        }
        await framesOn(page, scene, SETTLE_FRAMES);
        expect([page.device.destroyedUses, page.device.liveShared().map(({descriptor: {size}}) => size)]).toEqual([0, [{width: (VIEW.width - RESIZES) * 8, height: (VIEW.height - RESIZES) * 16}]]);
    });

    test("a child that is stopped after it drew, before the page shows it, leaves no texture and no use of one that is gone", async () => {
        for (const stop of [(scene: HostedWorldScene) => scene.view.close(), (scene: HostedWorldScene) => scene.child.world.stop()]) {
            const {page, scene} = await shownScene();
            scene.child.show("changed");
            const onFrame = scene.view.frames.onNewFrame(() => {
                onFrame();
                stop(scene);
            });
            await framesOn(page, scene, SETTLE_FRAMES);
            page.world.entityManager.destroyEntity(scene.entity);
            await framesOn(page, scene, SETTLE_FRAMES);
            expect([page.device.destroyedUses, page.device.liveShared().length, page.world.resources.get(HostedGpuWorlds).count]).toEqual([0, 0, 0]);
        }
    });

    test("when the page gets a new device, the child goes on drawing on it, and the page never shows it a texture of the old one", async () => {
        const {page, scene} = await shownScene(), before = page.device, old = shownTexture(scene);
        page.loseDevice();
        await framesOn(page, scene, SETTLE_FRAMES);
        const {device} = page, shown = device.submittedPasses.flatMap(boundTextures).filter(isShared);
        expect([scene.view.state, old.destroyed, before.liveShared().length, shown.length > 0, shown.every(texture => device.textures.includes(texture))]).toEqual(["running", true, 0, true, true]);
        expect(GpuDeviceResource.deviceOf(scene.child.world).device === (device as unknown)).toBe(true);
    });
});
