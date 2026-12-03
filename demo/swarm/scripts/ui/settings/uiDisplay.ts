import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {UiDisplaySettings} from "@jsengine/engine/ui";
import {SwarmConfig} from "../../../generated/config";
import {SwarmSettingsMenuSystem} from "./settingsMenu";
import type {SystemCtor} from "@jsengine/engine/core";
import {TitleSelectSystem} from "../title/titleSelect";

export class SwarmUiDisplaySystem extends System {
    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [SwarmSettingsMenuSystem, TitleSelectSystem];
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
