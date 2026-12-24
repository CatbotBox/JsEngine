import {Resource} from "../../engine/core";
import type {World} from "../../engine/core";
import type {HostedWorldFrames} from "../../engine/hostedWorlds/hostedWorldFrames";
import {HostedWorldRendering} from "../../engine/hostedWorlds/hostedWorldRendering";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import {installGpuBackend, replaceGpuPresentation} from "./gpuBackend";
import type {GpuPresentation} from "./gpuBackend";
import {GpuCanvasPixelPresenter} from "./gpuCanvasPixelPresenter";
import {GpuDeviceResource} from "./gpuDeviceResource";
import {GpuTextureSurface} from "./gpuTextureSurface";
import type {GpuWorldViewFrame} from "./gpuWorldViewFrame";

function presentationInView(parentGpu: GpuDeviceResource, frames: HostedWorldFrames): GpuPresentation {
    const drawn = new GpuTextureSurface(parentGpu.device, parentGpu.format);
    const device = new GpuDeviceResource(parentGpu.device, parentGpu.frameOn(drawn), undefined, other => parentGpu.frameOn(other));
    const surface = {
        size: () => ({widthPx: frames.size.width, heightPx: frames.size.height}),
        onResize: (listener: () => void) => frames.onResize(listener),
    };
    const presenter = new GpuCanvasPixelPresenter(surface, device, (x, y) => {
        const {width: widthPx, height: heightPx} = frames.size;
        const {picture, release} = drawn.hold(), frame: GpuWorldViewFrame = {bitmap: picture, widthPx, heightPx};
        frames.receive({frame, screenUnit: {x, y}, release});
    });
    return {device, presenter};
}

export class HostedGpuWorlds extends Resource {
    private readonly _framesByChild = new Map<World, HostedWorldFrames>();

    public get count(): number {
        return this._framesByChild.size;
    }

    public install(parent: World, child: World, frames: HostedWorldFrames, passes: readonly RenderPassCtor[]): void {
        const {device, presenter} = this.presentationOn(parent, frames);
        installGpuBackend(child, device, presenter, passes);
        this._framesByChild.set(child, frames);
        const forget = (): void => {
            this._framesByChild.delete(child);
            child.onStopped.remove(forget);
        };
        child.onStopped.add(forget);
    }

    public moveToDeviceOf(parent: World): void {
        for (const [child, frames] of this._framesByChild) {
            frames.withdraw();
            replaceGpuPresentation(child, () => this.presentationOn(parent, frames));
        }
    }

    private presentationOn(parent: World, frames: HostedWorldFrames): GpuPresentation {
        return presentationInView(GpuDeviceResource.deviceOf(parent), frames);
    }
}

export function provideHostedGpu(world: World): void {
    const hosted = world.resources.getOrCreate(HostedGpuWorlds);
    hosted.moveToDeviceOf(world);
    world.resources.insert(new HostedWorldRendering("gpu", (child, frames, passes) => hosted.install(world, child, frames, passes)));
}
