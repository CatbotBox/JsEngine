export const STICK_MIN_PX = 96;
export const STICK_VIEWPORT_PERCENT = 30;
export const STICK_MAX_PX = 160;
export const BUTTON_MIN_PX = 44;
export const BUTTON_VIEWPORT_PERCENT = 13;
export const BUTTON_MAX_PX = 64;
export const GAP_MIN_PX = 8;
export const GAP_VIEWPORT_PERCENT = 2.5;
export const GAP_MAX_PX = 16;
export const OVERLAY_BUTTONS_PER_ROW = 4;
export const COLUMN_BUTTONS_PER_ROW = 2;

export const LEVER_LENGTH_FRACTION_OF_STICK = 1.35;
export const MAIN_BUTTON_FRACTION_OF_STICK = 0.75;

const PERCENT = 100;

export interface TouchControlSizes {
    readonly stickPx: number;
    readonly buttonPx: number;
    readonly gapPx: number;
}

function clampedViewportPx(minPx: number, viewportPercent: number, maxPx: number, viewportMinPx: number): number {
    return Math.min(maxPx, Math.max(minPx, viewportMinPx * viewportPercent / PERCENT));
}

export function touchControlSizesOf(viewportWidthPx: number, viewportHeightPx: number): TouchControlSizes {
    const viewportMinPx = Math.min(viewportWidthPx, viewportHeightPx);
    return {
        stickPx: clampedViewportPx(STICK_MIN_PX, STICK_VIEWPORT_PERCENT, STICK_MAX_PX, viewportMinPx),
        buttonPx: clampedViewportPx(BUTTON_MIN_PX, BUTTON_VIEWPORT_PERCENT, BUTTON_MAX_PX, viewportMinPx),
        gapPx: clampedViewportPx(GAP_MIN_PX, GAP_VIEWPORT_PERCENT, GAP_MAX_PX, viewportMinPx),
    };
}

export function buttonRowsWidthPx(buttonCount: number, buttonsPerRow: number, sizes: TouchControlSizes): number {
    const perRow = Math.min(buttonCount, buttonsPerRow);
    return perRow === 0 ? 0 : perRow * sizes.buttonPx + (perRow - 1) * sizes.gapPx;
}

export function buttonRowsHeightPx(buttonCount: number, buttonsPerRow: number, sizes: TouchControlSizes): number {
    const rows = Math.ceil(buttonCount / buttonsPerRow);
    return rows === 0 ? 0 : rows * sizes.buttonPx + (rows - 1) * sizes.gapPx;
}
