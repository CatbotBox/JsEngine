import {System} from "../../core";
import {DevicePixelRatio} from "../../rendering/devicePixelRatio";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UI_LOOKS, uiLookOf} from "../uiLook";
import {UiLayoutHooks} from "./uiLayoutHooks";
import type {UiDisplayScaleHook} from "./uiLayoutHooks";
import {UiScreenFit} from "./uiScreenFit";
import type {SystemCtor} from "../../core/system";

export class UiScreenFitSystem extends System {
    private readonly _hook: UiDisplayScaleHook = {
        displayScaleFor: (requestedScale, screenColumns, screenRows) => this.displayScaleFor(requestedScale, screenColumns, screenRows),
    };

    override systemGroup() {
        return RenderingSystemGroup;
    }

    protected onCreate() {
        this.world.resources.getOrCreate(UiLayoutHooks).displayScale = this._hook;
    }

    protected override onDestroy(): void {
        const hooks = this.world.resources.tryGet(UiLayoutHooks);
        if (hooks?.displayScale === this._hook) hooks.displayScale = undefined;
    }

    onUpdate() {
    }

    private displayScaleFor(requestedScale: number, screenColumns: number, screenRows: number): number {
        const fit = this.world.resources.tryGet(UiScreenFit);
        if (fit === undefined || uiLookOf(this.world) !== UI_LOOKS.window) return requestedScale;
        return fit.fitDisplayScale(requestedScale, screenColumns, screenRows, this.world.resources.tryGet(DevicePixelRatio)?.ratio);
    }
}

export const UI_SCREEN_FIT_SYSTEMS: readonly SystemCtor<System>[] = [UiScreenFitSystem];
