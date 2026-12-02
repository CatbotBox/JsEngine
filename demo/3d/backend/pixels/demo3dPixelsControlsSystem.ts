import {System} from "@jsengine/engine/core";
import {PixelsRenderBackend} from "@jsengine/engine/rendering";
import {MeshPixelPassSettings} from "@jsengine/backends/pixels/3d";
import {SupersamplePresetKeys} from "../../scripts/supersamplePresetKeys";
import {Demo3dConfig} from "../../generated/config";

const PIXELS_CONTROLS_PRIORITY = -20;

export class Demo3dPixelsControlsSystem extends System {
    private _supersamplePresets!: SupersamplePresetKeys;

    override priority(): number {
        return PIXELS_CONTROLS_PRIORITY;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(PixelsRenderBackend);
        this.requireResourceForUpdate(Demo3dConfig);
        this._supersamplePresets = new SupersamplePresetKeys(this.world);
    }

    onUpdate(): void {
        const preset = this._supersamplePresets.pressedPreset();
        if (preset === undefined) return;
        const settings = this.world.resources.tryGet(MeshPixelPassSettings);
        if (settings === undefined) return;
        settings.supersampleX = preset.x;
        settings.supersampleY = preset.y;
    }
}
