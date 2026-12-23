import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT, TextColor} from "@jsengine/engine/rendering";

export const EDITOR_CSS_COLORS = {
    background: TextColor.packedRgb(0x05070b),
    panel: TextColor.packedRgb(0x0c121b),
    panelRaised: TextColor.packedRgb(0x121a26),
    panelHover: TextColor.packedRgb(0x18222f),
    selection: TextColor.packedRgb(0x17324f),
    selectionStrong: TextColor.packedRgb(0x1f4a75),
    border: TextColor.packedRgb(0x243041),
    text: TextColor.packedRgb(0xd8dee9),
    muted: TextColor.packedRgb(0x8a96a8),
    accent: TextColor.packedRgb(0x4fa3f7),
    prefab: TextColor.packedRgb(0x6cb6ff),
    danger: TextColor.packedRgb(0xff6b6b),
    warning: TextColor.packedRgb(0xf0c060),
    axisX: TextColor.packedRgb(0xff5f57),
    axisY: TextColor.packedRgb(0x5ad65a),
    axisZ: TextColor.packedRgb(0x4fa3f7),
} as const;

export const EDITOR_CSS_RULE_COLORS = {
    consoleInfoText: TextColor.packedRgb(0xb8d6ff),
    gameStatsBackground: TextColor.packedRgb(0x0a0d12),
    consoleEntryBorder: TextColor.packedRgb(0x111a26),
    primaryButtonBackground: TextColor.packedRgb(0x173a5c),
    runningSystemState: TextColor.packedRgb(0x6fd08c),
} as const;

export const EDITOR_CURVE_COLORS = {
    guide: TextColor.packedRgb(0x2f3d52),
    selectedKey: TextColor.packedRgb(0xffb347),
    handle: TextColor.packedRgb(0xffd166),
} as const;

export const NATIVE_DARK_INPUT_COLORS = {
    background: TextColor.packedRgb(0x3b3b3b),
    border: TextColor.packedRgb(0x858585),
    placeholder: TextColor.packedRgb(0x757575),
} as const;

export const DISABLED_BUTTON_OPACITY = 0.45;
export const DOCK_DROP_PREVIEW_OPACITY = 0.22;

const BLUE_SHIFT = 0;
const FULL_OPACITY = 1;
const NO_RGB = 0;
const CHANNEL_SHIFTS: readonly number[] = [RED_SHIFT, GREEN_SHIFT, BLUE_SHIFT];

function blendedChannel(frontRgb: number, backRgb: number, shift: number, opacity: number): number {
    const front = (frontRgb >> shift) & CHANNEL_MASK, back = (backRgb >> shift) & CHANNEL_MASK;
    return Math.round(front * opacity + back * (FULL_OPACITY - opacity)) << shift;
}

export function seenThroughOpacity(front: TextColor, back: TextColor, opacity: number): TextColor {
    const frontRgb = TextColor.rgbOf(front), backRgb = TextColor.rgbOf(back);
    return TextColor.packedRgb(CHANNEL_SHIFTS.reduce((rgb, shift) => rgb | blendedChannel(frontRgb, backRgb, shift, opacity), NO_RGB));
}

export const EDITOR_CSS_DISABLED_TEXT = seenThroughOpacity(EDITOR_CSS_COLORS.text, EDITOR_CSS_COLORS.panelRaised, DISABLED_BUTTON_OPACITY);
export const EDITOR_CSS_DROP_PREVIEW = seenThroughOpacity(EDITOR_CSS_COLORS.accent, EDITOR_CSS_COLORS.panel, DOCK_DROP_PREVIEW_OPACITY);
