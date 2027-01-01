import {System} from "@jsengine/engine/core";
import type {World} from "@jsengine/engine/core";
import {AfterPhysicsSystemGroup} from "@jsengine/engine/physics";
import {UI_LOOKS, UiDisplaySettings, uiLookOf} from "@jsengine/engine/ui";
import {fractionOfPercent} from "./fractions";
import {loadedSettingsOf} from "./loadedSettings";
import {MarbleConfig, MarbleSettings} from "../generated/resources";

export function uiSizeWorksOn(world: World): boolean {
    return uiLookOf(world) === UI_LOOKS.window;
}

export class MarbleUiSizeSystem extends System {
    protected override systemGroup() {
        return AfterPhysicsSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleSettings);
    }

    onUpdate(): void {
        if (!uiSizeWorksOn(this.world)) return;
        const scale = fractionOfPercent(loadedSettingsOf(this.world).uiSizePercent);
        const display = this.world.resources.getOrCreate(UiDisplaySettings);
        if (display.scale !== scale) display.scale = scale;
    }
}
