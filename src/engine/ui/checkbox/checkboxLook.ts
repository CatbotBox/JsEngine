import {TextColor} from "../../rendering/textColor";
import type {UiToggle} from "../controls/uiToggle";
import type {UiToggleTheme} from "../controls/uiToggleTheme";
import type {UiCheckboxMark} from "./checkboxShapes";

export function markOf(toggle: Readonly<UiToggle>): UiCheckboxMark {
    if (toggle.mixed) return "dash";
    return toggle.on ? "check" : "none";
}

export function boxColorOf(toggle: Readonly<UiToggle>, theme: Readonly<UiToggleTheme>, labelForeground: TextColor): TextColor {
    const filled = toggle.on || toggle.mixed;
    const override = filled ? toggle.onColor : toggle.offColor;
    if (!TextColor.isDefault(override)) return override;
    const themed = filled ? theme.onColor : theme.offColor;
    return TextColor.isDefault(themed) ? labelForeground : themed;
}
