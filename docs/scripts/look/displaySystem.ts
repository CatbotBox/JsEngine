import {DevicePixelRatio} from "@jsengine/engine/rendering";
import {UI_GLYPH_SOURCES, UiDisplaySettings} from "@jsengine/engine/ui";
import {UiFontTextSettings} from "@jsengine/engine/ui/font";
import {ReaderTouchScrollSystem} from "../page/touchScrollSystem";
import type {System, SystemCtor} from "@jsengine/engine/core";
import {ReaderSystem} from "../shell/readerSystem";
import {paletteOf} from "./readerLook";
import {BODY_TEXT_ROWS, DRAWN_UI_SCALE} from "./readerMetrics";

const ONE_PIXEL_PER_CSS_PIXEL = 1;

export class ReaderDisplaySystem extends ReaderSystem {
    override updateBefore(): readonly SystemCtor<System>[] {
        return [ReaderTouchScrollSystem];
    }

    onUpdate(): void {
        const {resources} = this.world, display = resources.getOrCreate(UiDisplaySettings), font = resources.tryGet(UiFontTextSettings);
        const scale = DRAWN_UI_SCALE * (resources.tryGet(DevicePixelRatio)?.ratio ?? ONE_PIXEL_PER_CSS_PIXEL), {text} = paletteOf(this.world);
        if (display.scale !== scale) display.scale = scale;
        display.glyphSource = UI_GLYPH_SOURCES.host;
        if (font === undefined) return;
        if (font.sizeRows !== BODY_TEXT_ROWS) font.sizeRows = BODY_TEXT_ROWS;
        if (font.defaultForeground !== text) font.defaultForeground = text;
    }
}
