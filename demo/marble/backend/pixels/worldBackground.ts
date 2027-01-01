import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {PixelRenderSettings} from "@jsengine/backends/pixels";
import {MarbleConfig} from "../../generated/resources";
import {BoardPaletteSystem} from "../../scripts/boardPalette";
import {Backdrop} from "../../scripts/components";

const BACKDROP_ROWS = {read: {backdrop: Backdrop}};

export class WorldBackgroundSystem extends System {
    private readonly backdrops = this.createEntityQuery([Backdrop]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [BoardPaletteSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(PixelRenderSettings);
        this.requireAnyForUpdate(this.backdrops);
    }

    onUpdate(): void {
        this.backdrops.stream(BACKDROP_ROWS).consume(({backdrop}) => {
            const look = this.world.resources.get(MarbleConfig).levelSets[backdrop.paintedLevelSet]?.look;
            const settings = this.world.resources.get(PixelRenderSettings);
            if (look === undefined || settings.backgroundColor === look.plainBackground) return;
            settings.backgroundColor = look.plainBackground;
        });
    }
}
