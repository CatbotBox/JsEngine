import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";

export type UiModalColorKey = "backdrop" | "background" | "borderColor";

export type UiModalUnitsKey = "cornerRadius" | "paddingX" | "paddingY" | "gap";

export const UI_MODAL_COLOR_KEYS: readonly UiModalColorKey[] = ["backdrop", "background", "borderColor"];

export const UI_MODAL_UNITS_KEYS: readonly UiModalUnitsKey[] = ["cornerRadius", "paddingX", "paddingY", "gap"];

export const DEFAULT_MODAL_PADDING_X = 1;
export const DEFAULT_MODAL_GAP = 1;

export class UiModalStyle {
    public backdrop: TextColor = TextColor.DEFAULT;
    public background: TextColor = TextColor.BLACK;
    public border: UiBorderStyle = "single";
    public borderColor: TextColor = TextColor.DEFAULT;
    public cornerRadius = 0;
    public paddingX = DEFAULT_MODAL_PADDING_X;
    public paddingY = 0;
    public gap = DEFAULT_MODAL_GAP;
}

export function sameModalStyle(a: Readonly<UiModalStyle>, b: Readonly<UiModalStyle>): boolean {
    if (a.border !== b.border) return false;
    for (const key of UI_MODAL_COLOR_KEYS) {
        if (a[key] !== b[key]) return false;
    }
    for (const key of UI_MODAL_UNITS_KEYS) {
        if (a[key] !== b[key]) return false;
    }
    return true;
}

export function copyModalStyle(target: UiModalStyle, source: Readonly<UiModalStyle>): void {
    target.border = source.border;
    for (const key of UI_MODAL_COLOR_KEYS) target[key] = source[key];
    for (const key of UI_MODAL_UNITS_KEYS) target[key] = source[key];
}
