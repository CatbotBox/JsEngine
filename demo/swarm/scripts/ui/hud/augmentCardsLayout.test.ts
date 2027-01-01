import {World} from "@jsengine/engine/core";
import {insertRenderBackendMarker} from "@jsengine/engine/rendering";
import type {RenderBackendKind} from "@jsengine/engine/rendering";
import type {Int} from "@jsengine/engine/scene";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {AugmentChoiceBanner} from "../../../generated/resources";
import {Arrangement} from "../look/panelLayout";
import type {UiSpace} from "../look/uiSpace";
import {augmentCardsLayout} from "./augmentCardsLayout";
import type {AugmentCardsLayout} from "./augmentCardsLayout";

const FULL_ROW = {columns: 116 as Int, rows: 20 as Int, cardColumns: 36 as Int};
const NARROW_ROW = {columns: 72 as Int, rows: 26 as Int, cardColumns: 22 as Int, minScreenWidthPx: 480 as Int};
const STACK = {columns: 68 as Int, rows: 28 as Int, cardColumns: 66 as Int};
const FULL_ROW_LAYOUT: AugmentCardsLayout = {arrangement: Arrangement.Row, ...FULL_ROW, headArrangement: Arrangement.Row};
const NARROW_ROW_LAYOUT: AugmentCardsLayout = {
    arrangement: Arrangement.Row, columns: NARROW_ROW.columns, rows: NARROW_ROW.rows, cardColumns: NARROW_ROW.cardColumns, headArrangement: Arrangement.Stack,
};
const STACK_LAYOUT: AugmentCardsLayout = {arrangement: Arrangement.Stack, ...STACK, headArrangement: Arrangement.Row};
const DESKTOP: UiSpace = {columns: 160, rows: 45};
const DESKTOP_WIDTH_PX = 1280;
const EDITOR_PANEL: UiSpace = {columns: 61.75, rows: 23};
const EDITOR_PANEL_WIDTH_PX = 494;
const UPRIGHT_PHONE: UiSpace = {columns: 65, rows: 23};
const UPRIGHT_PHONE_WIDTH_PX = 390;
const NARROW_AND_ROOMY: UiSpace = {columns: 60, rows: 36};
const TERMINAL_ROWS = 24;
const TOO_FEW_TERMINAL_COLUMNS = NARROW_ROW.columns - 1;
const WIDE_TERMINAL_COLUMNS = 120;
const STANDARD_TERMINAL_COLUMNS = 80;

function banner(): AugmentChoiceBanner {
    const config = new AugmentChoiceBanner();
    Object.assign(config.layout, {rowColumns: FULL_ROW.columns, rowRows: FULL_ROW.rows, stackColumns: STACK.columns, stackRows: STACK.rows});
    Object.assign(config.narrowRow, NARROW_ROW);
    config.rowCardColumns = FULL_ROW.cardColumns;
    config.stackCardColumns = STACK.cardColumns;
    return config;
}

function layoutOn(backend: RenderBackendKind, space: UiSpace, screenWidthPx: number): AugmentCardsLayout {
    const world = new World({platform: new MemoryPlatform()});
    insertRenderBackendMarker(world, backend);
    return augmentCardsLayout(world, banner(), space, screenWidthPx);
}

function terminalLayout(columns: number): AugmentCardsLayout {
    return layoutOn("cells", {columns, rows: TERMINAL_ROWS}, columns);
}

describe("augmentCardsLayout", () => {
    test("a screen with room for the full-size row keeps it", () => {
        expect(layoutOn("pixels", DESKTOP, DESKTOP_WIDTH_PX)).toEqual(FULL_ROW_LAYOUT);
    });

    test("a small window shows the narrower row", () => {
        expect(layoutOn("pixels", EDITOR_PANEL, EDITOR_PANEL_WIDTH_PX)).toEqual(NARROW_ROW_LAYOUT);
        expect(layoutOn("gpu", EDITOR_PANEL, EDITOR_PANEL_WIDTH_PX)).toEqual(NARROW_ROW_LAYOUT);
    });

    test("an upright phone keeps the list", () => {
        expect(layoutOn("pixels", UPRIGHT_PHONE, UPRIGHT_PHONE_WIDTH_PX)).toEqual(STACK_LAYOUT);
    });

    test("the list stays where the narrower row would need smaller text", () => {
        expect(layoutOn("pixels", NARROW_AND_ROOMY, EDITOR_PANEL_WIDTH_PX)).toEqual(STACK_LAYOUT);
    });

    test("a terminal shows the widest arrangement its columns hold", () => {
        expect(terminalLayout(WIDE_TERMINAL_COLUMNS)).toEqual(FULL_ROW_LAYOUT);
        expect(terminalLayout(STANDARD_TERMINAL_COLUMNS)).toEqual(NARROW_ROW_LAYOUT);
        expect(terminalLayout(NARROW_ROW.columns)).toEqual(NARROW_ROW_LAYOUT);
        expect(terminalLayout(TOO_FEW_TERMINAL_COLUMNS)).toEqual(STACK_LAYOUT);
    });
});
