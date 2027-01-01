import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PixelsRenderBackend} from "@jsengine/engine/rendering";
import {mixRgb, PixelRenderSettings} from "@jsengine/backends/pixels";
import {SwarmArena} from "../../scripts/arena/arena";
import {SkySystem} from "../../scripts/arena/sky";
import {SwarmConfig} from "../../generated/resources";

export class SwarmPixelsSkySystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SkySystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(PixelsRenderBackend);
        this.requireResourceForUpdate(SwarmArena);
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const arena = this.world.resources.get(SwarmArena), sectors = this.world.resources.get(SwarmConfig).backdrop.sky.sectors;
        if (sectors.length === 0) return;
        const shown = sectors[arena.shownSector].pixelsColor, incoming = sectors[arena.incomingSector].pixelsColor;
        this.world.resources.getOrCreate(PixelRenderSettings).backgroundColor = mixRgb(shown, incoming, arena.incomingSectorOpacity);
    }
}
