import {Resource} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {DevicePixelRatio, ONE_DEVICE_PIXEL_PER_CSS_PIXEL} from "@jsengine/engine/rendering";
import {UNSCALED_WORLD_VIEW} from "@jsengine/engine/ui";
import type {UiWorldView} from "@jsengine/engine/ui";
import {editorAppLookKindOf} from "./editorAppLook";

export class EditorAppUiDensity extends Resource {
    public applied = ONE_DEVICE_PIXEL_PER_CSS_PIXEL;
}

export function wantedUiDensityOf(world: World): number {
    if (editorAppLookKindOf(world) !== "window") return ONE_DEVICE_PIXEL_PER_CSS_PIXEL;
    return world.resources.tryGet(DevicePixelRatio)?.ratio ?? ONE_DEVICE_PIXEL_PER_CSS_PIXEL;
}

export function appliedUiDensityOf(world: World): number {
    return world.resources.tryGet(EditorAppUiDensity)?.applied ?? ONE_DEVICE_PIXEL_PER_CSS_PIXEL;
}

export function worldViewPixelScaleFor(world: World, projectPixelScaleOrNone: number | undefined): number {
    return projectPixelScaleOrNone ?? Math.max(UNSCALED_WORLD_VIEW, Math.round(appliedUiDensityOf(world)));
}

export function rescaledWorldView(view: UiWorldView, pixelScale: number): boolean {
    if (view.pixelScale === pixelScale) return false;
    view.pixelScale = pixelScale;
    return true;
}
