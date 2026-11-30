import {System, Unchanged} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {UiBox} from "./uiBox";
import {UiButton} from "./uiButton";
import {copyButtonStyle, sameButtonStyle, UI_BUTTON_BOX_COLOR_KEYS, UiButtonStyle} from "./uiButtonStyle";
import {UiInteractable} from "./uiInteractable";
import {UiLayout} from "./uiLayout";
import {disabledLookColor, resolvedBorder, resolvedColor, resolvedUnits} from "./uiStyleOverrides";
import {UI_BUTTON_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";

const INCLUDE_DISABLED = true;
const DERIVED_COMPONENTS = [UiBox, UiText, UiLayout];
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

function applyButtonStyle(button: Readonly<UiButton>, theme: Readonly<UiButtonStyle>, disabled: boolean, box: UiBox, text: UiText, layout: UiLayout): boolean {
    let changed = false;
    for (const key of UI_BUTTON_BOX_COLOR_KEYS) {
        const color = resolvedColor(button[key], theme[key]);
        if (box[key] === color) continue;
        box[key] = color;
        changed = true;
    }
    const border = resolvedBorder(button.border, theme.border);
    const cornerRadius = resolvedUnits(button.cornerRadius, theme.cornerRadius);
    const disabledForeground = resolvedColor(button.disabledForeground, theme.disabledForeground);
    const foreground = disabledLookColor(resolvedColor(button.foreground, theme.foreground), disabledForeground, disabled);
    const paddingX = resolvedUnits(button.paddingX, theme.paddingX);
    const paddingY = resolvedUnits(button.paddingY, theme.paddingY);
    if (box.border !== border || box.cornerRadius !== cornerRadius) {
        box.border = border;
        box.cornerRadius = cornerRadius;
        changed = true;
    }
    if (text.foreground !== foreground) {
        text.foreground = foreground;
        changed = true;
    }
    if (layout.paddingLeft !== paddingX || layout.paddingRight !== paddingX || layout.paddingTop !== paddingY || layout.paddingBottom !== paddingY) {
        layout.paddingLeft = paddingX;
        layout.paddingRight = paddingX;
        layout.paddingTop = paddingY;
        layout.paddingBottom = paddingY;
        changed = true;
    }
    return changed;
}

export class UiButtonSystem extends System {
    private readonly _buttons = this.createEntityQuery([UiButton, UiBox, UiText, UiLayout]);
    private readonly _appliedTheme = new UiButtonStyle();
    private _appliedThemeSource: Readonly<UiTheme> | undefined;

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override priority(): number {
        return UI_BUTTON_PRIORITY;
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._buttons);
    }

    onUpdate() {
        const theme = this.world.resources.tryGet(UiTheme) ?? builtInUiTheme();
        const themeChanged = theme !== this._appliedThemeSource || !sameButtonStyle(theme.button, this._appliedTheme);
        if (themeChanged) {
            this._appliedThemeSource = theme;
            copyButtonStyle(this._appliedTheme, theme.button);
        }
        const style = theme.button;
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, filterBlackList: DERIVED_COMPONENTS, structuralFilter: "additions" as const};
        this._buttons.stream({read: {button: UiButton}, optional: OPTIONAL_COMPONENTS, write: {box: UiBox, text: UiText, layout: UiLayout}}, filter)
            .consume(({button, interactable, box, text, layout}) => applyButtonStyle(button, style, interactable?.disabled === true, box, text, layout) ? undefined : Unchanged);
    }
}
