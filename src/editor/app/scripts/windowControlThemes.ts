import {UiButtonTheme, UiDropdownTheme, UiModalTheme, UiSliderTheme, UiToggleTheme, UiTooltipTheme} from "@jsengine/engine/ui";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_DISABLED_TEXT} from "./editorCssColors";
import {WINDOW_SHAPES} from "./editorCssShapes";
import {WINDOW_SPACING} from "./editorCssSpacing";

export const WINDOW_DROPDOWN_INDICATOR_ROOM = " ";

export function withFields<Theme extends object>(theme: Theme, fields: Partial<Theme>): Theme {
    return Object.assign(theme, fields);
}

export function windowButtonTheme(): UiButtonTheme {
    return withFields(new UiButtonTheme(), {
        foreground: css.text,
        disabledForeground: EDITOR_CSS_DISABLED_TEXT,
        background: css.panelRaised,
        hoveredBackground: css.panelHover,
        pressedBackground: css.selectionStrong,
        focusedBackground: css.selection,
        disabledBackground: css.panelRaised,
        borderColor: css.border,
        hoveredBorderColor: css.accent,
        pressedBorderColor: css.accent,
        focusedBorderColor: css.accent,
        disabledBorderColor: css.border,
        border: "none",
        cornerRadius: WINDOW_SHAPES.buttonRadius,
        paddingX: WINDOW_SHAPES.buttonPaddingX,
        paddingY: WINDOW_SPACING.buttonPaddingY,
    });
}

export function windowToggleTheme(): UiToggleTheme {
    return withFields(new UiToggleTheme(), {look: "checkbox", onColor: css.accent, offColor: css.muted, disabledColor: EDITOR_CSS_DISABLED_TEXT});
}

export function windowSliderTheme(): UiSliderTheme {
    return withFields(new UiSliderTheme(), {fillColor: css.accent, trackColor: css.border, thumbColor: css.text, disabledColor: EDITOR_CSS_DISABLED_TEXT});
}

export function windowDropdownTheme(): UiDropdownTheme {
    return withFields(new UiDropdownTheme(), {
        indicator: WINDOW_DROPDOWN_INDICATOR_ROOM,
        indicatorColor: css.text,
        popupBackground: css.panelRaised,
        popupBorderColor: css.accent,
        optionForeground: css.text,
        highlightBackground: css.selectionStrong,
        highlightForeground: css.text,
        disabledColor: EDITOR_CSS_DISABLED_TEXT,
        popupBorder: "none",
    });
}

export function windowModalTheme(): UiModalTheme {
    return withFields(new UiModalTheme(), {
        background: css.panel,
        border: "none",
        borderColor: css.border,
        cornerRadius: WINDOW_SHAPES.modalRadius,
        paddingX: WINDOW_SPACING.modalPaddingX,
        paddingY: WINDOW_SPACING.modalPaddingY,
        gap: WINDOW_SPACING.modalGap,
    });
}

export function windowTooltipTheme(): UiTooltipTheme {
    return withFields(new UiTooltipTheme(), {background: css.panelRaised, foreground: css.text, borderColor: css.border});
}
