import type {Resource} from "@jsengine/engine/core";
import {UiColorFieldTheme, UiPickerTheme, UiVectorFieldTheme} from "@jsengine/engine/ui";
import {UiCheckboxTheme} from "@jsengine/engine/ui/checkbox";
import {UiToastTheme} from "@jsengine/engine/ui/notice";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_DISABLED_TEXT} from "./editorCssColors";
import {WINDOW_SHAPES} from "./editorCssShapes";
import {windowButtonTheme, windowDropdownTheme, windowModalTheme, windowSliderTheme, windowToggleTheme, windowTooltipTheme, withFields} from "./windowControlThemes";
import {windowDockTheme, windowFoldoutTheme, windowListTheme, windowMenuTheme, windowSplitTheme, windowTabsTheme, windowTreeTheme} from "./windowListThemes";

export function windowVectorFieldTheme(): UiVectorFieldTheme {
    return withFields(new UiVectorFieldTheme(), {
        xLabelColor: css.axisX,
        yLabelColor: css.axisY,
        zLabelColor: css.axisZ,
        wLabelColor: css.warning,
        unitColor: css.muted,
        disabledColor: EDITOR_CSS_DISABLED_TEXT,
        fieldBackground: css.background,
        focusedFieldBackground: css.selection,
    });
}

export function windowColorFieldTheme(): UiColorFieldTheme {
    return withFields(new UiColorFieldTheme(), {
        disabledForeground: EDITOR_CSS_DISABLED_TEXT,
        popupBackground: css.panelRaised,
        popupBorder: "none",
        popupBorderColor: css.accent,
        partBorderColor: css.border,
        focusedPartBorderColor: css.accent,
        hexForeground: css.text,
        hexBackground: css.background,
        focusedHexBackground: css.selection,
        swatchColumns: WINDOW_SHAPES.colorSwatchColumns,
        showsHex: false,
    });
}

export function windowPickerTheme(): UiPickerTheme {
    return withFields(new UiPickerTheme(), {
        popupBackground: css.panelRaised,
        popupBorder: "none",
        popupBorderColor: css.accent,
        searchBackground: css.background,
        highlightBackground: css.selectionStrong,
        highlightForeground: css.text,
        emptyForeground: css.muted,
        disabledForeground: EDITOR_CSS_DISABLED_TEXT,
    });
}

export function windowToastTheme(): UiToastTheme {
    return withFields(new UiToastTheme(), {background: css.panelRaised, foreground: css.text, border: "none", borderColor: css.border});
}

export function windowCheckboxTheme(): UiCheckboxTheme {
    return withFields(new UiCheckboxTheme(), {markColor: css.background, emptyColor: css.background});
}

export function windowUiThemes(): readonly Resource[] {
    return [
        windowButtonTheme(), windowToggleTheme(), windowSliderTheme(), windowDropdownTheme(), windowModalTheme(), windowTooltipTheme(),
        windowListTheme(), windowTreeTheme(), windowTabsTheme(), windowSplitTheme(), windowDockTheme(), windowFoldoutTheme(), windowMenuTheme(),
        windowVectorFieldTheme(), windowColorFieldTheme(), windowPickerTheme(), windowToastTheme(), windowCheckboxTheme(),
    ];
}
