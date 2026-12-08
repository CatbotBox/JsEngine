import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {PixelsRenderBackend} from "@jsengine/engine/rendering";
import {PixelPresenterResource, PixelRenderSettings} from "@jsengine/backends/pixels";
import {TanksConfig} from "../../generated/config";

const MIN_PIXELS_PER_UNIT = 1;

export class TanksPixelsFitSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(PixelsRenderBackend);
        this.requireResourceForUpdate(TanksConfig);
    }

    onUpdate(): void {
        const {widthPx, heightPx} = PixelPresenterResource.presenterOf(this.world).size();
        const config = this.world.resources.get(TanksConfig);
        const fitted = Math.max(MIN_PIXELS_PER_UNIT, Math.floor(Math.min(widthPx / config.viewWidthUnits, heightPx / config.viewHeightUnits)));
        const settings = this.world.resources.getOrCreate(PixelRenderSettings);
        if (settings.pixelsPerScreenUnitX !== fitted) settings.pixelsPerScreenUnitX = fitted;
    }
}
