import type {Resource} from "@jsengine/engine/core";
import {UiColorFieldTheme, UiPickerTheme, UiVectorFieldTheme} from "@jsengine/engine/ui";
import {UiCheckboxTheme} from "@jsengine/engine/ui/checkbox";
import {UiToastTheme} from "@jsengine/engine/ui/notice";
import {WINDOW_COLORS as colors, DISABLED_TEXT_COLOR} from "./windowColors";
import {WINDOW_SHAPES} from "./windowShapes";
import {windowButtonTheme, windowDropdownTheme, windowModalTheme, windowSliderTheme, windowToggleTheme, windowTooltipTheme, withFields} from "./windowControlThemes";
import {windowDockTheme, windowFoldoutTheme, windowListTheme, windowMenuTheme, windowSplitTheme, windowTabsTheme, windowTreeTheme} from "./windowListThemes";

export function windowVectorFieldTheme(): UiVectorFieldTheme {
    return withFields(new UiVectorFieldTheme(), {
        xLabelColor: colors.axisX,
        yLabelColor: colors.axisY,
        zLabelColor: colors.axisZ,
        wLabelColor: colors.warning,
        unitColor: colors.muted,
        disabledColor: DISABLED_TEXT_COLOR,
        fieldBackground: colors.background,
        focusedFieldBackground: colors.selection,
    });
}

export function windowColorFieldTheme(): UiColorFieldTheme {
    return withFields(new UiColorFieldTheme(), {
        disabledForeground: DISABLED_TEXT_COLOR,
        popupBackground: colors.panelRaised,
        popupBorder: "none",
        popupBorderColor: colors.accent,
        partBorderColor: colors.border,
        focusedPartBorderColor: colors.accent,
        hexForeground: colors.text,
        hexBackground: colors.background,
        focusedHexBackground: colors.selection,
        swatchColumns: WINDOW_SHAPES.colorSwatchColumns,
        showsHex: false,
    });
}

export function windowPickerTheme(): UiPickerTheme {
    return withFields(new UiPickerTheme(), {
        popupBackground: colors.panelRaised,
        popupBorder: "none",
        popupBorderColor: colors.accent,
        searchBackground: colors.background,
        highlightBackground: colors.selectionStrong,
        highlightForeground: colors.text,
        emptyForeground: colors.muted,
        disabledForeground: DISABLED_TEXT_COLOR,
    });
}

export function windowToastTheme(): UiToastTheme {
    return withFields(new UiToastTheme(), {background: colors.panelRaised, foreground: colors.text, border: "none", borderColor: colors.border});
}

export function windowCheckboxTheme(): UiCheckboxTheme {
    return withFields(new UiCheckboxTheme(), {markColor: colors.background, emptyColor: colors.background});
}

export function windowUiThemes(): readonly Resource[] {
    return [
        windowButtonTheme(), windowToggleTheme(), windowSliderTheme(), windowDropdownTheme(), windowModalTheme(), windowTooltipTheme(),
        windowListTheme(), windowTreeTheme(), windowTabsTheme(), windowSplitTheme(), windowDockTheme(), windowFoldoutTheme(), windowMenuTheme(),
        windowVectorFieldTheme(), windowColorFieldTheme(), windowPickerTheme(), windowToastTheme(), windowCheckboxTheme(),
    ];
}
