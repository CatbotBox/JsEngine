import {TextColor} from "@jsengine/engine/rendering";
import type {EditorAppLook} from "./editorAppLook";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_RULE_COLORS} from "./editorCssColors";
import {WINDOW_BASE_UI_SCALE} from "./editorCssFont";
import {WINDOW_SHAPES} from "./editorCssShapes";

export const WINDOW_APP_LOOK: EditorAppLook = {
    kind: "window",
    baseUiScale: WINDOW_BASE_UI_SCALE,
    fieldCornerRadius: WINDOW_SHAPES.fieldRadius,
    fieldPaddingX: WINDOW_SHAPES.fieldPaddingX,
    roles: {
        surface: css.background,
        bar: css.panel,
        panel: css.panel,
        field: css.background,
        raisedButton: css.panelRaised,
        heading: css.muted,
        note: css.muted,
        overlay: TextColor.DEFAULT,
    },
    consoleLevels: {
        log: css.text,
        info: EDITOR_CSS_RULE_COLORS.consoleInfoText,
        warn: css.warning,
        error: css.danger,
        debug: css.muted,
    },
    toasts: {
        info: {foreground: css.text, borderColor: css.border},
        warn: {foreground: css.warning, borderColor: css.warning},
        error: {foreground: css.danger, borderColor: css.danger},
    },
    text: css.text,
    note: css.muted,
    problem: css.danger,
    warning: css.warning,
    fieldLabel: css.muted,
    fieldBackground: css.background,
    focusedFieldBackground: css.selection,
    toolbarChecked: css.selectionStrong,
    textFieldOrNone: {
        foreground: css.text,
        placeholderColor: css.muted,
        selectionBackground: css.selectionStrong,
        caretColor: css.text,
    },
    glyphs: {moveUp: "↑", moveDown: "↓", removeItem: "✕", componentMenu: "⋮"},
    projectItem: {
        badgeWidth: WINDOW_SHAPES.badgeWidth,
        badgeHeight: WINDOW_SHAPES.badgeHeight,
        badgeCornerRadius: WINDOW_SHAPES.badgeRadius,
        itemCornerRadius: WINDOW_SHAPES.projectItemRadius,
    },
};
