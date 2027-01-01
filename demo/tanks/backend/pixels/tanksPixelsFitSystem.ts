import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {PixelsRenderBackend} from "@jsengine/engine/rendering";
import {PixelPresenterResource, PixelRenderSettings} from "@jsengine/backends/pixels";
import {TanksConfig} from "../../generated/resources";
import {ArtScale} from "../../scripts/art/artScale";
import {pixelsPerUnitFittingView} from "../../scripts/viewFit";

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
        const fitted = pixelsPerUnitFittingView(this.world.resources.get(TanksConfig), widthPx, heightPx);
        if (fitted === undefined) return;
        this.world.resources.getOrCreate(ArtScale).fit(fitted, this.world.time.deltaTimeMs);
        const settings = this.world.resources.getOrCreate(PixelRenderSettings);
        if (settings.pixelsPerScreenUnitX !== fitted) settings.pixelsPerScreenUnitX = fitted;
    }
}
