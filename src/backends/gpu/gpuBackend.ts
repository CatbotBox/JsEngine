import type {World} from "../../engine/core";
import {recreateSystems} from "../../engine/core/recreateSystems";
import {insertRenderBackendMarker} from "../../engine/rendering/renderBackend";
import {createRenderPasses} from "../../engine/rendering/renderPasses";
import type {RenderPassCtor} from "../../engine/rendering/renderPasses";
import type {PixelPresenter} from "../pixels/pixelPresenter";
import {PixelPresenterResource} from "../pixels/pixelPresenterResource";
import {PixelRenderSystemGroup} from "../pixels/pixelRenderSystemGroup";
import type {GpuDeviceResource} from "./gpuDeviceResource";

export interface GpuPresentation {
    readonly device: GpuDeviceResource;
    readonly presenter: PixelPresenter;
}

function insertGpuPresentation(world: World, {device, presenter}: GpuPresentation): void {
    world.resources.insert(device);
    world.resources.insert(device.frame.stats);
    world.resources.insert(new PixelPresenterResource(presenter));
}

export function installGpuBackend(world: World, device: GpuDeviceResource, presenter: PixelPresenter, passes: readonly RenderPassCtor[]): void {
    insertRenderBackendMarker(world, "gpu");
    insertGpuPresentation(world, {device, presenter});
    createRenderPasses(world, passes);
}

export function pauseGpuRendering(world: World): void {
    const rendering = world.tryGetSystem(PixelRenderSystemGroup);
    if (rendering !== undefined) rendering.enabled = false;
}

export function replaceGpuPresentation(world: World, createPresentation: () => GpuPresentation): void {
    recreateSystems(world, [PixelRenderSystemGroup], () => insertGpuPresentation(world, createPresentation()));
}
