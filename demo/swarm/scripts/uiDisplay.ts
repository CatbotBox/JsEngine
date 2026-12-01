import {BeforeTranslationSystemGroup, System} from "@jsengine/engine/core";
import {UiDisplaySettings} from "@jsengine/engine/ui";
import {SwarmConfig} from "./config";
import {UI_DISPLAY_PRIORITY} from "./frameOrder";

export class SwarmUiDisplaySystem extends System {
    private readonly _displaySettings = this.createEntityQuery([UiDisplaySettings]);

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override priority(): number {
        return UI_DISPLAY_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(SwarmConfig);
    }

    onUpdate(): void {
        const config = this.world.resources.get(SwarmConfig);
        const glyphSource = config.glyphSource;
        const row = this._displaySettings.tryGetSingleton({settings: UiDisplaySettings}, {includeEntity: true});
        if (row === undefined || (row.settings.scale === config.uiScale && row.settings.glyphSource === glyphSource)) return;
        const settings = this.world.entityManager.getComponent<UiDisplaySettings>(row.entity, UiDisplaySettings)!;
        settings.scale = config.uiScale;
        settings.glyphSource = glyphSource;
    }
}
