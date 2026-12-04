import {System} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {RenderingSystemGroup} from "@jsengine/engine/rendering";
import {EditorAppUiDensity, wantedUiDensityOf} from "./uiDensity";
import {appliedUiScale, applyUiScale} from "./uiScalePreference";

export class EditorAppUiDensitySystem extends System {
    override updateBefore(): readonly SystemCtor<System>[] {
        return [RenderingSystemGroup];
    }

    onUpdate(): void {
        const world = this.world, wanted = wantedUiDensityOf(world);
        const density = world.resources.getOrCreate(EditorAppUiDensity);
        if (density.applied === wanted) return;
        const factor = appliedUiScale(world);
        density.applied = wanted;
        applyUiScale(world, factor);
    }
}
