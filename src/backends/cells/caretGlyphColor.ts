import {CHANNEL_MASK, GREEN_SHIFT, RED_SHIFT} from "../../engine/rendering/packedRgb";
import {TextColor} from "../../engine/rendering/textColor";
import {DEFAULT_TEXT_FOREGROUND_RGB, resolveTextColorRgb} from "../../engine/rendering/textColorPalette";

const RED_LUMA = 0.299;
const GREEN_LUMA = 0.587;
const BLUE_LUMA = 0.114;
const LIGHT_LUMA = 128;

function isLight(color: TextColor): boolean {
    const rgb = resolveTextColorRgb(color, DEFAULT_TEXT_FOREGROUND_RGB);
    const luma = RED_LUMA * ((rgb >> RED_SHIFT) & CHANNEL_MASK) + GREEN_LUMA * ((rgb >> GREEN_SHIFT) & CHANNEL_MASK) + BLUE_LUMA * (rgb & CHANNEL_MASK);
    return luma >= LIGHT_LUMA;
}

export function caretGlyphColor(caret: TextColor, under: TextColor): TextColor {
    const caretIsLight = isLight(caret);
    if (!TextColor.isDefault(under) && isLight(under) !== caretIsLight) return under;
    return caretIsLight ? TextColor.BLACK : TextColor.WHITE;
}
