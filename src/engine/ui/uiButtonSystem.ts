import {System, Unchanged} from "../core";
import {RenderingSystemGroup} from "../rendering/renderingSystemGroup";
import {TextColor} from "../rendering/textColor";
import type {UiBorderStyle} from "./layout/flexStyle";
import {UiBox} from "./uiBox";
import {INHERIT_THEME_BORDER, UiButton} from "./uiButton";
import type {UiButtonBorder} from "./uiButton";
import {copyButtonStyle, sameButtonStyle, UI_BUTTON_BOX_COLOR_KEYS, UiButtonStyle} from "./uiButtonStyle";
import {UiLayout} from "./uiLayout";
import {UI_BUTTON_PRIORITY} from "./uiSystemPriorities";
import {UiText} from "./uiText";
import {builtInUiTheme, UiTheme} from "./uiTheme";

const INCLUDE_DISABLED = true;
const DERIVED_COMPONENTS = [UiBox, UiText, UiLayout];

function resolvedColor(override: TextColor, theme: TextColor): TextColor {
    return TextColor.isDefault(override) ? theme : override;
}

function resolvedBorder(override: UiButtonBorder, theme: UiBorderStyle): UiBorderStyle {
    return override === INHERIT_THEME_BORDER ? theme : override;
}

function resolvedUnits(override: number | undefined, theme: number): number {
    return override ?? theme;
}

function applyButtonStyle(button: Readonly<UiButton>, theme: Readonly<UiButtonStyle>, box: UiBox, text: UiText, layout: UiLayout): boolean {
    let changed = false;
    for (const key of UI_BUTTON_BOX_COLOR_KEYS) {
        const color = resolvedColor(button[key], theme[key]);
        if (box[key] === color) continue;
        box[key] = color;
        changed = true;
    }
    const border = resolvedBorder(button.border, theme.border);
    const cornerRadius = resolvedUnits(button.cornerRadius, theme.cornerRadius);
    const foreground = resolvedColor(button.foreground, theme.foreground);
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
        this._buttons.stream({read: {button: UiButton}, write: {box: UiBox, text: UiText, layout: UiLayout}}, filter)
            .consume(({button, box, text, layout}) => applyButtonStyle(button, style, box, text, layout) ? undefined : Unchanged);
    }
}
