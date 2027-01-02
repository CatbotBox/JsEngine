import {TextColor} from "@jsengine/engine/rendering";
import {DEFAULT_UI_SCALE} from "@jsengine/engine/ui";
import {CELLS_BLUEPRINT_LOOK} from "./cellsBlueprintLook";
import {defaultCodeAreaColors} from "@jsengine/engine/ui/codeArea";
import type {EditorAppLook} from "./editorAppLook";
import {hierarchyCountText} from "./hierarchyCountText";
import {START_SCENE_SUFFIX} from "./hierarchyTreeShape";

const RAISED_BUTTON_PALETTE_INDEX = 238;
const SQUARE_CORNERS = 0;
const NO_FIELD_PADDING = 0;
const OVERLAY_PALETTE_INDEX = 236;
const FIELD_BACKGROUND_PALETTE_INDEX = 236;
const FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX = 238;
const BADGE_WIDTH_COLUMNS = 6;
const BADGE_HEIGHT_ROWS = 3;
const ROW_GAP_COLUMNS = 1;
const NO_SPACING = 0;
const WHOLE_CELL = 1;
export const CELLS_LABEL_COLUMNS = 12;

export const CELLS_APP_LOOK: EditorAppLook = {
    kind: "cells",
    baseUiScale: DEFAULT_UI_SCALE,
    fieldCornerRadius: SQUARE_CORNERS,
    fieldPaddingX: NO_FIELD_PADDING,
    fieldPaddingY: NO_FIELD_PADDING,
    roles: {
        surface: TextColor.DEFAULT,
        bar: TextColor.DEFAULT,
        panel: TextColor.DEFAULT,
        field: TextColor.DEFAULT,
        nativeField: TextColor.DEFAULT,
        raisedButton: TextColor.palette(RAISED_BUTTON_PALETTE_INDEX),
        heading: TextColor.DEFAULT,
        note: TextColor.BRIGHT_BLACK,
        overlay: TextColor.palette(OVERLAY_PALETTE_INDEX),
    },
    consoleLevels: {
        log: TextColor.DEFAULT,
        info: TextColor.BRIGHT_CYAN,
        warn: TextColor.YELLOW,
        error: TextColor.BRIGHT_RED,
        debug: TextColor.BRIGHT_BLACK,
    },
    toasts: {
        info: {},
        warn: {foreground: TextColor.BRIGHT_YELLOW, borderColor: TextColor.YELLOW},
        error: {foreground: TextColor.BRIGHT_RED, borderColor: TextColor.RED},
    },
    text: TextColor.DEFAULT,
    note: TextColor.BRIGHT_BLACK,
    problem: TextColor.RED,
    warning: TextColor.YELLOW,
    fieldLabel: TextColor.DEFAULT,
    fieldBackground: TextColor.palette(FIELD_BACKGROUND_PALETTE_INDEX),
    focusedFieldBackground: TextColor.palette(FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX),
    toolbarChecked: TextColor.BLUE,
    textFieldOrNone: undefined,
    glyphs: {moveUp: "^", moveDown: "v", removeItem: "×", componentMenu: "…", pickEntity: "@", resizeGrip: "◢"},
    chevronColorOrNone: undefined,
    projectItem: {badgeWidth: BADGE_WIDTH_COLUMNS, badgeHeight: BADGE_HEIGHT_ROWS, badgeCornerRadius: SQUARE_CORNERS, itemCornerRadius: SQUARE_CORNERS, startSceneBorderOrNone: TextColor.BRIGHT_BLUE, startSceneOutlineOrNone: undefined, pictureOrNone: undefined},
    spacings: {},
    inspector: {labelColumns: CELLS_LABEL_COLUMNS, columnGap: ROW_GAP_COLUMNS, rowPaddingX: NO_SPACING, rowGap: NO_SPACING, foldoutPaddingBottom: NO_SPACING, pickPaddingX: NO_SPACING, rowAlign: "stretch"},
    readOnlyBadgeOrNone: undefined,
    settingsFormOrNone: undefined,
    primaryButtonOrNone: undefined,
    dropdownButtonOrNone: undefined,
    inferredBadgeOrNone: undefined,
    listAddTextOrNone: undefined,
    dialog: {fieldLabels: "beside", fieldGap: NO_SPACING, contentWidthOrNone: undefined},
    consoleColumnsOrNone: undefined,
    consoleFiltersOrNone: undefined,
    consoleDividerOrNone: undefined,
    folderPictureOrNone: undefined,
    startSceneSuffix: START_SCENE_SUFFIX,
    floatingPanelStep: WHOLE_CELL,
    blueprint: CELLS_BLUEPRINT_LOOK,
    code: {colors: defaultCodeAreaColors(), scrollbarOrNone: undefined},
    curveGraphColors: {},
    hierarchyCountText,
};
