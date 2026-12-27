import {CHANNEL_MASK, Color, GREEN_SHIFT, RED_SHIFT, TextColor} from "@jsengine/engine/rendering";

export const WINDOW_COLORS = {
    background: TextColor.hex("#05070b"),
    panel: TextColor.hex("#0c121b"),
    panelRaised: TextColor.hex("#121a26"),
    panelHover: TextColor.hex("#18222f"),
    selection: TextColor.hex("#17324f"),
    selectionStrong: TextColor.hex("#1f4a75"),
    border: TextColor.hex("#243041"),
    text: TextColor.hex("#d8dee9"),
    muted: TextColor.hex("#8a96a8"),
    accent: TextColor.hex("#4fa3f7"),
    prefab: TextColor.hex("#6cb6ff"),
    danger: TextColor.hex("#ff6b6b"),
    warning: TextColor.hex("#f0c060"),
    axisX: TextColor.hex("#ff5f57"),
    axisY: TextColor.hex("#5ad65a"),
    axisZ: TextColor.hex("#4fa3f7"),
} as const;

export const WINDOW_DETAIL_COLORS = {
    consoleInfoText: TextColor.hex("#b8d6ff"),
    gameStatsBackground: TextColor.hex("#0a0d12"),
    consoleEntryBorder: TextColor.hex("#111a26"),
    primaryButtonBackground: TextColor.hex("#173a5c"),
    runningSystemState: TextColor.hex("#6fd08c"),
} as const;

export const EDITOR_CURVE_COLORS = {
    guide: TextColor.hex("#2f3d52"),
    selectedKey: TextColor.hex("#ffb347"),
    handle: TextColor.hex("#ffd166"),
} as const;

export const NATIVE_DARK_INPUT_COLORS = {
    background: TextColor.hex("#3b3b3b"),
    border: TextColor.hex("#858585"),
    placeholder: TextColor.hex("#757575"),
} as const;

const DISABLED_BUTTON_OPACITY = 0.45;
const DOCK_DROP_PREVIEW_OPACITY = 0.22;

const BLUE_SHIFT = 0;
const FULL_OPACITY = 1;
const NO_RGB = 0;
const CHANNEL_SHIFTS: readonly number[] = [RED_SHIFT, GREEN_SHIFT, BLUE_SHIFT];

function blendedChannel(frontRgb: Color, backRgb: Color, shift: number, opacity: number): number {
    const front = (frontRgb >> shift) & CHANNEL_MASK, back = (backRgb >> shift) & CHANNEL_MASK;
    return Math.round(front * opacity + back * (FULL_OPACITY - opacity)) << shift;
}

export function seenThroughOpacity(front: TextColor, back: TextColor, opacity: number): TextColor {
    const frontRgb = TextColor.rgbOf(front), backRgb = TextColor.rgbOf(back);
    return TextColor.packedRgb(Color.packedRgb(CHANNEL_SHIFTS.reduce((rgb, shift) => rgb | blendedChannel(frontRgb, backRgb, shift, opacity), NO_RGB)));
}

export const DISABLED_TEXT_COLOR = seenThroughOpacity(WINDOW_COLORS.text, WINDOW_COLORS.panelRaised, DISABLED_BUTTON_OPACITY);
export const DROP_PREVIEW_COLOR = seenThroughOpacity(WINDOW_COLORS.accent, WINDOW_COLORS.panel, DOCK_DROP_PREVIEW_OPACITY);
