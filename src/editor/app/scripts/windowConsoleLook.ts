import {HALF} from "@jsengine/engine/math";
import {SCREEN_UNIT_HEIGHT_PER_WIDTH} from "@jsengine/engine/rendering";
import type {TextColor} from "@jsengine/engine/rendering";
import type {EditorConsoleLevel} from "../../editorProtocol";
import type {EditorAppConsoleFilterColors, EditorAppConsoleFilterLook} from "./editorAppLook";
import {EDITOR_CSS_COLORS as css, NATIVE_DARK_INPUT_COLORS, seenThroughOpacity} from "./editorCssColors";
import {EDITOR_CSS_OPACITY} from "./editorCssShapes";
import {WINDOW_SPACING as spacing} from "./editorCssSpacing";

const SHOWN_FILTER: EditorAppConsoleFilterColors = {
    foreground: css.text,
    background: css.panelRaised,
    borderColor: css.border,
    countBackground: css.background,
    counts: {log: css.text, info: css.text, warn: css.warning, error: css.danger, debug: css.text},
};

function dimmed(color: TextColor): TextColor {
    return seenThroughOpacity(color, css.panel, EDITOR_CSS_OPACITY.inactiveConsoleFilter);
}

function dimmedCounts(counts: Readonly<Record<EditorConsoleLevel, TextColor>>): Record<EditorConsoleLevel, TextColor> {
    return {log: dimmed(counts.log), info: dimmed(counts.info), warn: dimmed(counts.warn), error: dimmed(counts.error), debug: dimmed(counts.debug)};
}

const HIDDEN_FILTER: EditorAppConsoleFilterColors = {
    foreground: dimmed(SHOWN_FILTER.foreground),
    background: dimmed(SHOWN_FILTER.background),
    borderColor: dimmed(SHOWN_FILTER.borderColor),
    countBackground: dimmed(SHOWN_FILTER.countBackground),
    counts: dimmedCounts(SHOWN_FILTER.counts),
};

export const WINDOW_CONSOLE_FILTERS: EditorAppConsoleFilterLook = {
    searchPlaceholder: NATIVE_DARK_INPUT_COLORS.placeholder,
    shown: SHOWN_FILTER,
    hidden: HIDDEN_FILTER,
    countGap: spacing.consoleCountGap,
    countPaddingX: spacing.consoleCountPaddingX,
    countMinWidth: spacing.consoleCountMinWidth,
    countHeight: spacing.consoleCountHeight,
    countCornerRadius: spacing.consoleCountHeight * SCREEN_UNIT_HEIGHT_PER_WIDTH * HALF,
};
