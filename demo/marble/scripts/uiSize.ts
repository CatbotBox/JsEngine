import {System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {activeRenderBackend, Camera, ScreenSize} from "@jsengine/engine/rendering";
import {UiDisplaySettings} from "@jsengine/engine/ui";
import {fractionOfPercent} from "./fractions";
import {loadedSettingsOf} from "./progress";
import {MarbleConfig, MarbleSettings} from "../generated/config";
import type {UiSizeFit} from "../generated/config";

const UNSCALED = 1;
const CELLS_BACKEND = "cells";

function flooredToStep(scale: number, step: number): number {
    return Math.floor(scale / step) * step;
}

export function uiSizeWorksOn(world: World): boolean {
    const backend = activeRenderBackend(world);
    return backend !== undefined && backend !== CELLS_BACKEND;
}

export function uiScaleFor(fit: UiSizeFit, columns: number, rows: number, uiSizePercent: number): number {
    const fitted = Math.max(UNSCALED, flooredToStep(Math.min(columns / fit.referenceColumns, rows / fit.referenceRows), fit.scaleStep));
    const wanted = flooredToStep(fitted * fractionOfPercent(uiSizePercent), fit.scaleStep);
    const roomiest = flooredToStep(Math.min(columns / fit.minLayoutColumns, rows / fit.minLayoutRows), fit.scaleStep);
    return Math.max(fit.minScale, Math.min(wanted, roomiest));
}

export class MarbleUiSizeSystem extends System {
    private readonly _cameras = this.createEntityQuery([Camera, ScreenSize]);

    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleSettings);
        this.requireAnyForUpdate(this._cameras);
    }

    onUpdate(): void {
        if (!uiSizeWorksOn(this.world)) return;
        const camera = this._cameras.tryGetSingleton({screenSize: ScreenSize});
        if (camera === undefined) return;
        const fit = this.world.resources.get(MarbleConfig).uiSizeFit, settings = loadedSettingsOf(this.world);
        const scale = uiScaleFor(fit, camera.screenSize.x, camera.screenSize.y, settings.uiSizePercent);
        const display = this.world.resources.getOrCreate(UiDisplaySettings);
        if (display.scale !== scale) display.scale = scale;
    }
}
