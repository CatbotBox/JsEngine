import {System} from "@jsengine/engine/core";
import {UiDisplaySettings} from "@jsengine/engine/ui";
import {SwarmConfig} from "../generated/config";
import {UI_DISPLAY_PRIORITY} from "./frameOrder";

export class SwarmUiDisplaySystem extends System {
    override priority(): number {
        return UI_DISPLAY_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const config = this.world.resources.get(SwarmConfig);
        const glyphSource = config.glyphSource;
        const settings = this.world.resources.tryGet(UiDisplaySettings);
        if (settings === undefined || (settings.scale === config.uiScale && settings.glyphSource === glyphSource)) return;
        settings.scale = config.uiScale;
        settings.glyphSource = glyphSource;
    }
}
