import {System, Unchanged} from "../../core";
import {RenderingSystemGroup} from "../../rendering/renderingSystemGroup";
import {UiBox} from "../node/uiBox";
import {UiButton} from "./uiButton";
import {builtInUiButtonTheme, buttonThemeOf, UI_BUTTON_BOX_COLOR_KEYS} from "./uiButtonTheme";
import {UiThemeWatch} from "../uiThemeWatch";
import type {UiButtonTheme} from "./uiButtonTheme";
import {UiInteractable} from "../input/uiInteractable";
import {UiLayout} from "../node/uiLayout";
import {disabledLookColor, resolvedBorder, resolvedColor, resolvedUnits} from "../node/uiStyleOverrides";
import {UiText} from "../node/uiText";
import {UiLayoutSystem} from "../node/uiLayoutSystem";
import type {SystemCtor} from "../../core/system";

const INCLUDE_DISABLED = true;
const DERIVED_COMPONENTS = [UiBox, UiText, UiLayout];
const OPTIONAL_COMPONENTS = {interactable: UiInteractable};

function applyButtonStyle(button: Readonly<UiButton>, theme: Readonly<UiButtonTheme>, disabled: boolean, box: UiBox, text: UiText, layout: UiLayout): boolean {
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
    private readonly _themeWatch = new UiThemeWatch(builtInUiButtonTheme());

    override systemGroup() {
        return RenderingSystemGroup;
    }

    override derivesOnlyPresentation(): boolean {
        return true;
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [UiLayoutSystem];
    }

    protected onCreate() {
        this.requireAnyForUpdate(this._buttons);
    }

    onUpdate() {
        const theme = buttonThemeOf(this.world);
        const themeChanged = this._themeWatch.changed(theme);
        const filter = themeChanged
            ? {includeDisabled: INCLUDE_DISABLED}
            : {includeDisabled: INCLUDE_DISABLED, filterLastUpdated: this.lastUpdateStamp, filterBlackList: DERIVED_COMPONENTS, structuralFilter: "additions" as const};
        this._buttons.stream({read: {button: UiButton}, optional: OPTIONAL_COMPONENTS, write: {box: UiBox, text: UiText, layout: UiLayout}}, filter)
            .consume(({button, interactable, box, text, layout}) => applyButtonStyle(button, theme, interactable?.disabled === true, box, text, layout) ? undefined : Unchanged);
    }
}

export const UI_BUTTON_SYSTEMS: readonly SystemCtor<System>[] = [UiButtonSystem];
