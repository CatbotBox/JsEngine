import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {GpuRenderBackend} from "@jsengine/engine/rendering";
import {PixelPresenterResource, PixelRenderSettings} from "@jsengine/backends/pixels";
import {pixelsPerUnitFittingArena, SwarmArena, SwarmArenaSystem} from "../../scripts/arena/arena";

export class SwarmGpuArenaFitSystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmArenaSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(GpuRenderBackend);
        this.requireResourceForUpdate(SwarmArena);
    }

    onUpdate(): void {
        const {widthPx, heightPx} = PixelPresenterResource.presenterOf(this.world).size();
        const fitted = pixelsPerUnitFittingArena(this.world.resources.get(SwarmArena), widthPx, heightPx);
        if (fitted === undefined) return;
        const settings = this.world.resources.getOrCreate(PixelRenderSettings);
        if (settings.pixelsPerScreenUnitX !== fitted) settings.pixelsPerScreenUnitX = fitted;
    }
}
