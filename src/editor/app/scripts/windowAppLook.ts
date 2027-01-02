import {TextColor} from "@jsengine/engine/rendering";
import type {EditorAppLook} from "./editorAppLook";
import {WINDOW_COLORS as colors, WINDOW_DETAIL_COLORS, EDITOR_CURVE_COLORS, NATIVE_DARK_INPUT_COLORS} from "./windowColors";
import {WINDOW_BASE_UI_SCALE} from "./windowFont";
import {WINDOW_SHAPES_PX, WINDOW_SHAPES} from "./windowShapes";
import {pxAcross} from "./windowLengths";
import {WINDOW_SPACING as spacing} from "./windowSpacing";
import {hierarchyCaptionText} from "./hierarchyCountText";
import {WINDOW_CODE_COLORS} from "./windowCodeColors";
import {WINDOW_BLUEPRINT_LOOK} from "./windowBlueprintLook";
import {WINDOW_CONSOLE_FILTERS} from "./windowConsoleLook";
import {pictureBoxOf} from "./projectItemLook";

const NO_START_SUFFIX = "";
const READ_ONLY_BADGE_TEXT = "read-only";
const INFERRED_BADGE_TEXT = "inferred (not saved)";
const LIST_ADD_TEXT = "+ Add";
const NO_PADDING = 0;
const NO_GAP = 0;

export const WINDOW_APP_LOOK: EditorAppLook = {
    kind: "window",
    baseUiScale: WINDOW_BASE_UI_SCALE,
    fieldCornerRadius: WINDOW_SHAPES.fieldRadius,
    fieldPaddingX: WINDOW_SHAPES.fieldPaddingX,
    fieldPaddingY: spacing.fieldPaddingY,
    roles: {
        surface: colors.background,
        bar: colors.panel,
        panel: colors.panel,
        field: colors.background,
        nativeField: NATIVE_DARK_INPUT_COLORS.background,
        raisedButton: colors.panelRaised,
        heading: colors.muted,
        note: colors.muted,
        overlay: TextColor.DEFAULT,
    },
    consoleLevels: {
        log: colors.text,
        info: WINDOW_DETAIL_COLORS.consoleInfoText,
        warn: colors.warning,
        error: colors.danger,
        debug: colors.muted,
    },
    toasts: {
        info: {foreground: colors.text, borderColor: colors.border},
        warn: {foreground: colors.warning, borderColor: colors.warning},
        error: {foreground: colors.danger, borderColor: colors.danger},
    },
    text: colors.text,
    note: colors.muted,
    problem: colors.danger,
    warning: colors.warning,
    fieldLabel: colors.muted,
    fieldBackground: colors.background,
    focusedFieldBackground: colors.selection,
    toolbarChecked: colors.selectionStrong,
    textFieldOrNone: {
        foreground: colors.text,
        placeholderColor: colors.muted,
        selectionBackground: colors.selectionStrong,
        caretColor: colors.text,
    },
    glyphs: {moveUp: "↑", moveDown: "↓", removeItem: "✕", componentMenu: "⋮", pickEntity: "◎", resizeGrip: "◢"},
    chevronColorOrNone: colors.text,
    projectItem: {
        badgeWidth: spacing.projectItemIconWidth,
        badgeHeight: spacing.projectItemIconHeight,
        badgeCornerRadius: WINDOW_SHAPES.badgeRadius,
        itemCornerRadius: WINDOW_SHAPES.projectItemRadius,
        startSceneBorderOrNone: undefined,
        startSceneOutlineOrNone: colors.accent,
        pictureOrNone: pictureBoxOf("grid"),
    },
    spacings: {
        menuBar: {layout: {paddingLeft: spacing.menuBarPaddingX, paddingRight: spacing.menuBarPaddingX, paddingTop: spacing.menuBarPaddingY, paddingBottom: spacing.menuBarPaddingY}},
        menuTitles: {layout: {gap: spacing.menuBarTitleGap}},
        toolbar: {layout: {paddingLeft: spacing.toolbarPaddingX, paddingRight: spacing.toolbarPaddingX, paddingTop: spacing.toolbarPaddingY, paddingBottom: spacing.toolbarPaddingY}},
        toolbarGroup: {layout: {gap: spacing.toolbarGroupGap}},
        panelHeader: {
            layout: {paddingLeft: spacing.panelHeaderPaddingLeft, paddingRight: spacing.panelHeaderPaddingRight, paddingTop: spacing.panelHeaderPaddingTop, paddingBottom: spacing.panelHeaderPaddingBottom, gap: spacing.panelHeaderGap},
            buttons: {paddingX: spacing.panelHeaderButtonPaddingX, paddingY: spacing.panelHeaderButtonPaddingY},
        },
        searchRow: {layout: {paddingLeft: spacing.searchPaddingX, paddingRight: spacing.searchPaddingX, paddingTop: spacing.searchPaddingTop, paddingBottom: spacing.searchPaddingBottom}},
        hierarchyTree: {
            list: {rowHeight: spacing.treeRowHeight, rows: {paddingLeft: spacing.hierarchyBaseIndent, paddingRight: spacing.treeRowPaddingRight, paddingTop: spacing.treeRowPaddingY, paddingBottom: spacing.treeRowPaddingY}},
            treeIndent: spacing.hierarchyIndent,
        },
        entityHeader: {layout: {paddingLeft: spacing.entityHeaderPaddingX, paddingRight: spacing.entityHeaderPaddingX, paddingTop: spacing.entityHeaderPaddingY, paddingBottom: spacing.entityHeaderPaddingY, gap: spacing.entityHeaderGap}},
        inspectorBody: {layout: {paddingLeft: NO_PADDING, paddingRight: NO_PADDING}, size: {heightMode: "fit"}},
        addComponentRow: {
            layout: {justify: "center", paddingTop: spacing.addComponentMarginTop, paddingLeft: spacing.addComponentMarginX, paddingRight: spacing.addComponentMarginX},
            buttons: {paddingX: WINDOW_SHAPES.buttonPaddingX, paddingY: spacing.buttonPaddingY},
        },
        addComponentButton: {size: {minWidth: spacing.addComponentButtonMinWidth}},
        panelToolbar: {
            layout: {paddingLeft: spacing.panelToolbarPaddingX, paddingRight: spacing.panelToolbarPaddingX, paddingTop: spacing.panelToolbarPaddingY, paddingBottom: spacing.panelToolbarPaddingY, gap: spacing.panelToolbarGap},
            buttons: {paddingX: spacing.panelToolbarButtonPaddingX, paddingY: spacing.panelToolbarButtonPaddingY},
        },
        consoleSearch: {size: {widthMode: "fixed", width: spacing.consoleSearchWidth, minWidth: spacing.consoleSearchMinWidth}},
        consoleList: {
            list: {rowHeight: spacing.consoleRowHeight, rows: {paddingLeft: spacing.consoleRowPaddingX, paddingRight: spacing.consoleRowPaddingX, paddingTop: spacing.consoleRowPaddingY, paddingBottom: spacing.consoleRowPaddingY, gap: spacing.consoleRowGap}},
        },
        folderTree: {
            list: {rowHeight: spacing.folderRowHeight, rows: {paddingLeft: NO_PADDING, paddingRight: spacing.folderRowPaddingX, paddingTop: spacing.folderRowPaddingY, paddingBottom: spacing.folderRowPaddingY}},
            treeIndent: spacing.folderIndent,
            fixedWidth: spacing.folderTreeWidth,
        },
        projectBody: {layout: {gap: NO_GAP}},
        projectGrid: {
            layout: {paddingLeft: spacing.projectGridPadding, paddingRight: spacing.projectGridPadding, paddingTop: spacing.projectGridPaddingY, paddingBottom: spacing.projectGridPaddingY},
            list: {rowHeight: spacing.projectGridRowHeight, rows: {paddingLeft: spacing.projectItemPaddingX, paddingRight: spacing.projectItemPaddingX, paddingTop: spacing.projectItemPaddingY, gap: spacing.projectItemGap}},
            gridCellWidth: spacing.projectGridCellWidth,
        },
    },
    inspector: {
        labelColumns: spacing.fieldLabelWidth,
        columnGap: spacing.fieldColumnGap,
        rowPaddingX: spacing.componentBodyPaddingX,
        rowGap: spacing.fieldRowGap,
        foldoutPaddingBottom: spacing.componentBodyPaddingBottom,
        pickPaddingX: spacing.fieldPickPaddingX,
        rowAlign: "center",
    },
    readOnlyBadgeOrNone: READ_ONLY_BADGE_TEXT,
    primaryButtonOrNone: {
        background: WINDOW_DETAIL_COLORS.primaryButtonBackground,
        hoveredBackground: WINDOW_DETAIL_COLORS.primaryButtonBackground,
        borderColor: colors.accent,
        hoveredBorderColor: colors.accent,
    },
    dropdownButtonOrNone: {
        background: colors.background,
        hoveredBackground: colors.background,
        pressedBackground: colors.background,
        focusedBackground: colors.background,
        borderColor: colors.border,
        hoveredBorderColor: colors.border,
    },
    settingsFormOrNone: {
        contentWidth: spacing.settingsContentWidth,
        labelWidth: spacing.settingsLabelWidth,
        columnGap: spacing.settingsColumnGap,
        rowGap: spacing.settingsRowGap,
        hintGap: spacing.settingsHintGap,
        sectionGap: spacing.settingsSectionGap,
    },
    inferredBadgeOrNone: INFERRED_BADGE_TEXT,
    listAddTextOrNone: LIST_ADD_TEXT,
    dialog: {fieldLabels: "above", fieldGap: spacing.modalFieldGap, contentWidthOrNone: spacing.modalWidth},
    consoleColumnsOrNone: {marker: spacing.consoleMarkerWidth, time: spacing.consoleTimeWidth},
    consoleFiltersOrNone: WINDOW_CONSOLE_FILTERS,
    consoleDividerOrNone: WINDOW_DETAIL_COLORS.consoleEntryBorder,
    folderPictureOrNone: pictureBoxOf("tree"),
    startSceneSuffix: NO_START_SUFFIX,
    floatingPanelStep: pxAcross(WINDOW_SHAPES_PX.hairline),
    blueprint: WINDOW_BLUEPRINT_LOOK,
    code: {colors: WINDOW_CODE_COLORS, scrollbarOrNone: {trackColor: colors.background, thumbColor: colors.border}},
    curveGraphColors: {curveColor: colors.accent, disabledColor: colors.muted, guideColor: EDITOR_CURVE_COLORS.guide, keyColor: colors.text, selectedKeyColor: EDITOR_CURVE_COLORS.selectedKey, handleColor: EDITOR_CURVE_COLORS.handle},
    hierarchyCountText: hierarchyCaptionText,
};
