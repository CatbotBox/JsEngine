import {TextColor} from "../rendering/textColor";

export type UiToggleLook = "checkbox" | "switch";

export const UI_TOGGLE_LOOKS: Readonly<Record<UiToggleLook, UiToggleLook>> = {checkbox: "checkbox", switch: "switch"};

export class UiToggleStyle {
    public look: UiToggleLook = UI_TOGGLE_LOOKS.checkbox;
    public onColor: TextColor = TextColor.BRIGHT_GREEN;
    public offColor: TextColor = TextColor.DEFAULT;
    public disabledColor: TextColor = TextColor.BRIGHT_BLACK;
}

export function sameToggleStyle(a: Readonly<UiToggleStyle>, b: Readonly<UiToggleStyle>): boolean {
    return a.look === b.look && a.onColor === b.onColor && a.offColor === b.offColor && a.disabledColor === b.disabledColor;
}

export function copyToggleStyle(target: UiToggleStyle, source: Readonly<UiToggleStyle>): void {
    target.look = source.look;
    target.onColor = source.onColor;
    target.offColor = source.offColor;
    target.disabledColor = source.disabledColor;
}
