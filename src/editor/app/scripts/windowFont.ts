import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import type {UiFontTextOptions} from "@jsengine/engine/ui/font";
import {WINDOW_COLORS} from "./windowColors";

export const WINDOW_FONT = {
    family: `system-ui, -apple-system, "Segoe UI", sans-serif`,
    sizePx: 13,
    lineHeight: 1.4,
} as const;

export const WINDOW_ROW_PX = Math.round(WINDOW_FONT.sizePx * WINDOW_FONT.lineHeight);

const PIXELS_BACKEND_UNIT_WIDTH_PX = 8;

export const WINDOW_BASE_UI_SCALE = WINDOW_ROW_PX / (PIXELS_BACKEND_UNIT_WIDTH_PX * SCREEN_UNIT_HEIGHT_PER_WIDTH);

export const WINDOW_UI_FONT: UiFontTextOptions = {family: WINDOW_FONT.family, sizeRows: WINDOW_FONT.sizePx / WINDOW_ROW_PX, defaultForeground: WINDOW_COLORS.text};
