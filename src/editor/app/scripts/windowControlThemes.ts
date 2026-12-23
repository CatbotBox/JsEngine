import {UiButtonTheme, UiDropdownTheme, UiModalTheme, UiSliderTheme, UiToggleTheme, UiTooltipTheme} from "@jsengine/engine/ui";
import {WINDOW_COLORS as colors, DISABLED_TEXT_COLOR} from "./windowColors";
import {WINDOW_SHAPES} from "./windowShapes";
import {WINDOW_SPACING} from "./windowSpacing";

export const WINDOW_DROPDOWN_INDICATOR_ROOM = " ";

const TENTHS_SLIDER_COLUMNS = 11;

export function withFields<Theme extends object>(theme: Theme, fields: Partial<Theme>): Theme {
    return Object.assign(theme, fields);
}

export function windowButtonTheme(): UiButtonTheme {
    return withFields(new UiButtonTheme(), {
        foreground: colors.text,
        disabledForeground: DISABLED_TEXT_COLOR,
        background: colors.panelRaised,
        hoveredBackground: colors.panelHover,
        pressedBackground: colors.selectionStrong,
        focusedBackground: colors.selection,
        disabledBackground: colors.panelRaised,
        borderColor: colors.border,
        hoveredBorderColor: colors.accent,
        pressedBorderColor: colors.accent,
        focusedBorderColor: colors.accent,
        disabledBorderColor: colors.border,
        border: "none",
        cornerRadius: WINDOW_SHAPES.buttonRadius,
        paddingX: WINDOW_SHAPES.buttonPaddingX,
        paddingY: WINDOW_SPACING.buttonPaddingY,
    });
}

export function windowToggleTheme(): UiToggleTheme {
    return withFields(new UiToggleTheme(), {look: "checkbox", onColor: colors.accent, offColor: colors.muted, disabledColor: DISABLED_TEXT_COLOR});
}

export function windowSliderTheme(): UiSliderTheme {
    return withFields(new UiSliderTheme(), {trackColumns: TENTHS_SLIDER_COLUMNS, fillColor: colors.accent, trackColor: colors.border, thumbColor: colors.text, disabledColor: DISABLED_TEXT_COLOR});
}

export function windowDropdownTheme(): UiDropdownTheme {
    return withFields(new UiDropdownTheme(), {
        indicator: WINDOW_DROPDOWN_INDICATOR_ROOM,
        indicatorColor: colors.text,
        popupBackground: colors.panelRaised,
        popupBorderColor: colors.accent,
        optionForeground: colors.text,
        highlightBackground: colors.selectionStrong,
        highlightForeground: colors.text,
        disabledColor: DISABLED_TEXT_COLOR,
        popupBorder: "none",
    });
}

export function windowModalTheme(): UiModalTheme {
    return withFields(new UiModalTheme(), {
        background: colors.panel,
        border: "none",
        borderColor: colors.border,
        cornerRadius: WINDOW_SHAPES.modalRadius,
        paddingX: WINDOW_SPACING.modalPaddingX,
        paddingY: WINDOW_SPACING.modalPaddingY,
        gap: WINDOW_SPACING.modalGap,
    });
}

export function windowTooltipTheme(): UiTooltipTheme {
    return withFields(new UiTooltipTheme(), {background: colors.panelRaised, foreground: colors.text, borderColor: colors.border});
}
