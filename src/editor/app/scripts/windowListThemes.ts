import {TextColor} from "@jsengine/engine/rendering";
import {UI_MENU_CHECK_INDENTS, UI_MENU_SHORTCUT_LAYOUTS, UiDockTheme, UiFoldoutTheme, UiListTheme, UiMenuTheme, UiSplitTheme, UiTabsTheme, UiTreeTheme} from "@jsengine/engine/ui";
import {WINDOW_COLORS as colors, DISABLED_TEXT_COLOR, DROP_PREVIEW_COLOR} from "./windowColors";
import {WINDOW_SHAPES} from "./windowShapes";
import {WINDOW_SPACING} from "./windowSpacing";

const NO_SEPARATOR_GLYPH = "";
import {withFields} from "./windowControlThemes";

export function windowListTheme(): UiListTheme {
    return withFields(new UiListTheme(), {
        rowForeground: colors.text,
        hoveredRowBackground: colors.panelHover,
        selectedRowForeground: colors.text,
        selectedRowBackground: colors.selection,
        focusedSelectedRowForeground: colors.text,
        focusedSelectedRowBackground: colors.selectionStrong,
        cursorRowForeground: colors.accent,
    });
}

export function windowTreeTheme(): UiTreeTheme {
    return withFields(new UiTreeTheme(), {
        disclosureColor: colors.muted,
        dropOntoBackground: colors.selectionStrong,
        dropLineColor: colors.accent,
        renameBackground: colors.background,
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
        foreground: colors.muted,
        hoveredBackground: colors.panelHover,
        activeForeground: colors.text,
        activeBackground: TextColor.DEFAULT,
        stripBackground: colors.panel,
        focusedStripBackground: colors.panel,
        separatorGlyph: "",
        separatorColor: colors.panel,
        closeColor: colors.muted,
        activeUnderlineColor: colors.accent,
        activeUnderlineRows: WINDOW_SHAPES.tabUnderlineRows,
        stripBorderColor: colors.border,
        paddingX: WINDOW_SHAPES.tabPaddingX,
        closeGap: WINDOW_SHAPES.tabCloseGap,
        paddingY: WINDOW_SPACING.tabPaddingY,
        stripPaddingX: WINDOW_SPACING.tabStripPaddingX,
    });
}

export function windowSplitTheme(): UiSplitTheme {
    return withFields(new UiSplitTheme(), {look: "bar", thickness: WINDOW_SHAPES.splitterThickness, color: colors.border, draggedColor: colors.accent});
}

export function windowDockTheme(): UiDockTheme {
    return withFields(new UiDockTheme(), {previewBorder: "single", previewColor: colors.accent, previewBackground: DROP_PREVIEW_COLOR});
}

export function windowFoldoutTheme(): UiFoldoutTheme {
    return withFields(new UiFoldoutTheme(), {
        titleForeground: colors.text,
        headerBackground: colors.panelRaised,
        hoveredHeaderBackground: colors.panelHover,
        focusedHeaderBackground: colors.selectionStrong,
        headerPaddingLeft: WINDOW_SPACING.componentHeaderPaddingLeft,
        headerPaddingRight: WINDOW_SPACING.componentHeaderPaddingRight,
        headerPaddingY: WINDOW_SPACING.componentHeaderPaddingY,
    });
}

export function windowMenuTheme(): UiMenuTheme {
    return withFields(new UiMenuTheme(), {
        background: colors.panelRaised,
        border: "none",
        borderColor: colors.border,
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
        foreground: colors.text,
        highlightBackground: colors.selectionStrong,
        highlightForeground: colors.text,
        disabledForeground: DISABLED_TEXT_COLOR,
        shortcutForeground: colors.muted,
        separatorColor: colors.border,
        titleForeground: colors.text,
        titleHoveredBackground: colors.panelHover,
    });
}
