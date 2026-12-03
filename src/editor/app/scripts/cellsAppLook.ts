import {TextColor} from "@jsengine/engine/rendering";
import {DEFAULT_UI_SCALE} from "@jsengine/engine/ui";
import type {EditorAppLook} from "./editorAppLook";

const RAISED_BUTTON_PALETTE_INDEX = 238;
const SQUARE_CORNERS = 0;
const NO_FIELD_PADDING = 0;
const OVERLAY_PALETTE_INDEX = 236;
const FIELD_BACKGROUND_PALETTE_INDEX = 236;
const FOCUSED_FIELD_BACKGROUND_PALETTE_INDEX = 238;
const BADGE_WIDTH_COLUMNS = 6;
const BADGE_HEIGHT_ROWS = 3;

export const CELLS_APP_LOOK: EditorAppLook = {
    kind: "cells",
    baseUiScale: DEFAULT_UI_SCALE,
    fieldCornerRadius: SQUARE_CORNERS,
    fieldPaddingX: NO_FIELD_PADDING,
    roles: {
        surface: TextColor.DEFAULT,
        bar: TextColor.DEFAULT,
        panel: TextColor.DEFAULT,
        field: TextColor.DEFAULT,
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
    glyphs: {moveUp: "^", moveDown: "v", removeItem: "×", componentMenu: "…"},
    projectItem: {badgeWidth: BADGE_WIDTH_COLUMNS, badgeHeight: BADGE_HEIGHT_ROWS, badgeCornerRadius: SQUARE_CORNERS, itemCornerRadius: SQUARE_CORNERS},
};
