import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PixelsRenderBackend} from "@jsengine/engine/rendering";
import {PixelPresenterResource, PixelRenderSettings} from "@jsengine/backends/pixels";
import {fittedPixelsPerUnit, SwarmArena, SwarmArenaSystem} from "../../scripts/arena/arena";
import {SwarmConfig} from "../../generated/resources";

export class SwarmPixelsArenaFitSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(PixelsRenderBackend);
        this.requireResourceForUpdate(SwarmArena);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const {widthPx, heightPx} = PixelPresenterResource.presenterOf(this.world).size();
        const fitted = fittedPixelsPerUnit(this.world, widthPx, heightPx);
        if (fitted === undefined) return;
        const settings = this.world.resources.getOrCreate(PixelRenderSettings);
        if (settings.pixelsPerScreenUnitX !== fitted) settings.pixelsPerScreenUnitX = fitted;
    }
}
