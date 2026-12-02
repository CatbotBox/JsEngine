import {TextColor} from "../../rendering/textColor";
import {UiButton} from "./uiButton";
import {UiNodeComponent} from "../node/uiNodeComponent";
import type {UiToggleLook} from "./uiToggleTheme";

export const INHERIT_THEME_LOOK = "inherit";

export type UiToggleLookChoice = UiToggleLook | typeof INHERIT_THEME_LOOK;

export const UI_TOGGLE_LOOK_CHOICES: Readonly<Record<UiToggleLookChoice, UiToggleLookChoice>> = {inherit: INHERIT_THEME_LOOK, checkbox: "checkbox", switch: "switch"};

export class UiToggle extends UiNodeComponent {
    static override readonly requires = [UiButton];

    public on = false;
    public mixed = false;
    public look: UiToggleLookChoice = INHERIT_THEME_LOOK;
    public onColor: TextColor = TextColor.DEFAULT;
    public offColor: TextColor = TextColor.DEFAULT;
}
