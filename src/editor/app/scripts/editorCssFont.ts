import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import type {UiFontTextOptions} from "@jsengine/engine/ui/font";
import {EDITOR_CSS_COLORS} from "./editorCssColors";

export const EDITOR_CSS_FONT = {
    family: `system-ui, -apple-system, "Segoe UI", sans-serif`,
    sizePx: 13,
    lineHeight: 1.4,
} as const;

export const EDITOR_CSS_ROW_PX = Math.round(EDITOR_CSS_FONT.sizePx * EDITOR_CSS_FONT.lineHeight);

const PIXELS_BACKEND_UNIT_WIDTH_PX = 8;

export const WINDOW_BASE_UI_SCALE = EDITOR_CSS_ROW_PX / (PIXELS_BACKEND_UNIT_WIDTH_PX * SCREEN_UNIT_HEIGHT_PER_WIDTH);

export const WINDOW_UI_FONT: UiFontTextOptions = {family: EDITOR_CSS_FONT.family, sizeRows: EDITOR_CSS_FONT.sizePx / EDITOR_CSS_ROW_PX, defaultForeground: EDITOR_CSS_COLORS.text};
