import type {Color} from "../../../engine/rendering/color";
import {hexColorText} from "../../../engine/rendering/hexColor";

export {
    paletteRgb,
    resolveTextColorRgb as textColorRgb,
    DEFAULT_TEXT_FOREGROUND_RGB as THEME_FOREGROUND_RGB,
    DEFAULT_TEXT_BACKGROUND_RGB as THEME_BACKGROUND_RGB,
} from "../../../engine/rendering/textColorPalette";

const MAX_CACHED_CSS_COLORS = 4096;

export class CssColors {
    private readonly colors = new Map<Color, string>();

    public get(rgb: Color): string {
        let color = this.colors.get(rgb);
        if (color === undefined) {
            if (this.colors.size >= MAX_CACHED_CSS_COLORS) this.colors.clear();
            color = hexColorText(rgb);
            this.colors.set(rgb, color);
        }
        return color;
    }
}
