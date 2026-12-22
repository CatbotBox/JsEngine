import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {UiDisplaySettings} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/config";
import {swarmUiScaleOf} from "../../arena/arena";
import {SwarmSettingsMenuSystem} from "./settingsMenu";
import type {SystemCtor} from "@jsengine/engine/core";

export class SwarmUiDisplaySystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const config = this.world.resources.get(SwarmConfig);
        const glyphSource = config.glyphSource, uiScale = swarmUiScaleOf(this.world);
        const settings = this.world.resources.tryGet(UiDisplaySettings);
        if (settings === undefined || (settings.scale === uiScale && settings.glyphSource === glyphSource)) return;
        settings.scale = uiScale;
        settings.glyphSource = glyphSource;
    }
}
