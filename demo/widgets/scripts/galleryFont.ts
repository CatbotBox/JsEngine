import {LaunchParameters} from "@jsengine/engine/project";
import {installUiFontText} from "@jsengine/engine/ui/font";
import type {UiFontTextOptions} from "@jsengine/engine/ui/font";
import {GallerySystem} from "./gallerySystem";

export const UI_FONT_PARAMETER = "uiFont";
export const UI_FONT_ON = "1";

const FONT_PX = 13;
const ROW_PX = 18;

export const GALLERY_FONT: UiFontTextOptions = {family: "system-ui, sans-serif", sizeRows: FONT_PX / ROW_PX};

export class GalleryFontSystem extends GallerySystem {
    protected onCreate(): void {
        if (this.world.resources.tryGet(LaunchParameters)?.get(UI_FONT_PARAMETER) === UI_FONT_ON) installUiFontText(this.world, GALLERY_FONT);
    }

    onUpdate(): void {
    }
}
