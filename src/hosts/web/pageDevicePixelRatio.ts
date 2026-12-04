import type {World} from "../../engine/core/world";
import {DevicePixelRatio, isDevicePixelRatio, ONE_DEVICE_PIXEL_PER_CSS_PIXEL} from "../../engine/rendering/devicePixelRatio";
import type {RenderBackendKind} from "../../engine/rendering/renderBackend";
import type {PixelPresenterSize} from "../../backends/pixels/pixelPresenter";
import type {PageConnection} from "./worldWorkerPlatform";

export type DevicePixelRatioPage = Pick<PageConnection, "renderBackend" | "pixelPresenter">;

const CELL_GRID_BACKEND: RenderBackendKind = "cells";

export function devicePixelRatioOfSurface(size: PixelPresenterSize): number {
    return isDevicePixelRatio(size.devicePixelRatio) ? size.devicePixelRatio : ONE_DEVICE_PIXEL_PER_CSS_PIXEL;
}

export function installDevicePixelRatio(world: World, page: DevicePixelRatioPage): void {
    if (page.renderBackend() === CELL_GRID_BACKEND) return;
    const presenter = page.pixelPresenter();
    const shown = world.resources.insert(new DevicePixelRatio());
    const follow = (): void => {
        shown.ratio = devicePixelRatioOfSurface(presenter.size());
    };
    follow();
    presenter.onResize(follow);
}
