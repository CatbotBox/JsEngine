import {TextColor} from "@jsengine/engine/rendering";
import {UI_MENU_CHECK_INDENTS, UI_MENU_SHORTCUT_LAYOUTS, UiDockTheme, UiFoldoutTheme, UiListTheme, UiMenuTheme, UiSplitTheme, UiTabsTheme, UiTreeTheme} from "@jsengine/engine/ui";
import {EDITOR_CSS_COLORS as css, EDITOR_CSS_DISABLED_TEXT, EDITOR_CSS_DROP_PREVIEW} from "./editorCssColors";
import {WINDOW_SHAPES} from "./editorCssShapes";
import {WINDOW_SPACING} from "./editorCssSpacing";

const NO_SEPARATOR_GLYPH = "";
import {withFields} from "./windowControlThemes";

export function windowListTheme(): UiListTheme {
    return withFields(new UiListTheme(), {
        rowForeground: css.text,
        hoveredRowBackground: css.panelHover,
        selectedRowForeground: css.text,
        selectedRowBackground: css.selection,
        focusedSelectedRowForeground: css.text,
        focusedSelectedRowBackground: css.selectionStrong,
        cursorRowForeground: css.accent,
    });
}

export function windowTreeTheme(): UiTreeTheme {
    return withFields(new UiTreeTheme(), {
        disclosureColor: css.muted,
        dropOntoBackground: css.selectionStrong,
        dropLineColor: css.accent,
        renameBackground: css.background,
        disclosureColumns: WINDOW_SPACING.treeDisclosureColumns,
        badgePaddingX: WINDOW_SPACING.folderBadgePaddingX,
        badgeMinWidth: WINDOW_SPACING.folderBadgeMinWidth,
        badgeGap: WINDOW_SPACING.folderBadgeGap,
        badgeInsetY: WINDOW_SPACING.folderBadgeInsetY,
        badgeCornerRadius: WINDOW_SHAPES.badgeRadius,
    });
}

export function windowTabsTheme(): UiTabsTheme {
    return withFields(new UiTabsTheme(), {
        foreground: css.muted,
        hoveredBackground: css.panelHover,
        activeForeground: css.text,
        activeBackground: TextColor.DEFAULT,
        stripBackground: css.panel,
        focusedStripBackground: css.panel,
        separatorGlyph: "",
        separatorColor: css.panel,
        closeColor: css.muted,
        activeUnderlineColor: css.accent,
        activeUnderlineRows: WINDOW_SHAPES.tabUnderlineRows,
        stripBorderColor: css.border,
        paddingX: WINDOW_SHAPES.tabPaddingX,
        closeGap: WINDOW_SHAPES.tabCloseGap,
        paddingY: WINDOW_SPACING.tabPaddingY,
        stripPaddingX: WINDOW_SPACING.tabStripPaddingX,
    });
}

export function windowSplitTheme(): UiSplitTheme {
    return withFields(new UiSplitTheme(), {look: "bar", thickness: WINDOW_SHAPES.splitterThickness, color: css.border, draggedColor: css.accent});
}

export function windowDockTheme(): UiDockTheme {
    return withFields(new UiDockTheme(), {previewBorder: "single", previewColor: css.accent, previewBackground: EDITOR_CSS_DROP_PREVIEW});
}

export function windowFoldoutTheme(): UiFoldoutTheme {
    return withFields(new UiFoldoutTheme(), {
        titleForeground: css.text,
        headerBackground: css.panelRaised,
        hoveredHeaderBackground: css.panelHover,
        focusedHeaderBackground: css.selectionStrong,
        headerPaddingLeft: WINDOW_SPACING.componentHeaderPaddingLeft,
        headerPaddingRight: WINDOW_SPACING.componentHeaderPaddingRight,
        headerPaddingY: WINDOW_SPACING.componentHeaderPaddingY,
    });
}

export function windowMenuTheme(): UiMenuTheme {
    return withFields(new UiMenuTheme(), {
        background: css.panelRaised,
        border: "none",
        borderColor: css.border,
        cornerRadius: WINDOW_SHAPES.menuRadius,
        popupPaddingX: WINDOW_SHAPES.menuPaddingX,
        popupPaddingY: WINDOW_SHAPES.menuPaddingY,
        popupMinWidth: WINDOW_SHAPES.menuMinWidth,
        shortcutLayout: UI_MENU_SHORTCUT_LAYOUTS.row,
        shortcutGap: WINDOW_SHAPES.menuItemGap,
        rowCornerRadius: WINDOW_SHAPES.menuItemRadius,
        paddingX: WINDOW_SHAPES.menuItemPaddingX,
        rowPaddingY: WINDOW_SPACING.menuRowPaddingY,
        separatorRows: WINDOW_SPACING.menuSeparatorRows,
        separatorLineRows: WINDOW_SPACING.menuSeparatorLineRows,
        separatorGlyph: NO_SEPARATOR_GLYPH,
        checkIndent: UI_MENU_CHECK_INDENTS.row,
        titlePaddingX: WINDOW_SPACING.menuTitlePaddingX,
        titlePaddingY: WINDOW_SPACING.menuTitlePaddingY,
        foreground: css.text,
        highlightBackground: css.selectionStrong,
        highlightForeground: css.text,
        disabledForeground: EDITOR_CSS_DISABLED_TEXT,
        shortcutForeground: css.muted,
        separatorColor: css.border,
        titleForeground: css.text,
        titleHoveredBackground: css.panelHover,
    });
}
