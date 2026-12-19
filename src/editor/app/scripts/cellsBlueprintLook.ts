import {TextColor} from "@jsengine/engine/rendering";
import {UNZOOMED} from "../../model/blueprints";
import type {BlueprintCanvasScale} from "../../model/blueprints";
import type {EditorAppBlueprintLook} from "./blueprintLook";

const GRAPH_UNITS_PER_COLUMN = 10;
const GRAPH_UNITS_PER_ROW = 20;
const WHOLE_CELLS = 1;
const TITLE_MARGIN_CELLS = 2;
const PIN_LABELS_MARGIN_CELLS = 8;
const PIN_REACH_CELLS = 1.5;
const WIRE_REACH_CELLS = 1;
const CLICK_SLOP_CELLS = 1;
const NO_PADDING = 0;
const PIN_GAP_CELLS = 1;
const ONE_CELL_LINE = 1;
const BODY_PALETTE_INDEX = 236;
const EVENT_PALETTE_INDEX = 88;
const STATEMENT_PALETTE_INDEX = 24;
const EXPRESSION_PALETTE_INDEX = 22;
const UNKNOWN_PALETTE_INDEX = 239;
const SELECTION_PALETTE_INDEX = 130;
const WARNING_PALETTE_INDEX = 142;
const ASSET_PALETTE_INDEX = 208;
const RAN_PALETTE_INDEX = 29;
const HIT_PALETTE_INDEX = 129;
const BREAKPOINT_PALETTE_INDEX = 203;
const VALUE_PALETTE_INDEX = 223;
const UNLIT_WIRE_PALETTE_INDEX = 240;
const DETAILS_LABEL_COLUMNS = 16;
const DETAILS_SECTION_GAP_ROWS = 1;
const NO_EXTRA_THICKNESS = 0;
const ZOOM_STEPS = [0.6, 0.8, UNZOOMED, 1.5, 2];

function columnZoom(level: number): BlueprintCanvasScale {
    return {x: level, y: UNZOOMED};
}

export const CELLS_BLUEPRINT_LOOK: EditorAppBlueprintLook = {
    scale: {x: 1 / GRAPH_UNITS_PER_COLUMN, y: 1 / GRAPH_UNITS_PER_ROW},
    zoom: {steps: ZOOM_STEPS, layerScale: () => UNZOOMED, shown: columnZoom},
    measure: {graphUnitsPerCharacter: GRAPH_UNITS_PER_COLUMN, titleMarginCharacters: TITLE_MARGIN_CELLS, pinLabelsMarginCharacters: PIN_LABELS_MARGIN_CELLS},
    placementStep: WHOLE_CELLS,
    reach: {pin: PIN_REACH_CELLS, wire: WIRE_REACH_CELLS},
    clickSlop: CLICK_SLOP_CELLS,
    background: TextColor.DEFAULT,
    gridOrNone: undefined,
    body: TextColor.palette(BODY_PALETTE_INDEX),
    bodyOutlineOrNone: undefined,
    text: TextColor.DEFAULT,
    literal: TextColor.BRIGHT_BLACK,
    headers: {
        event: TextColor.palette(EVENT_PALETTE_INDEX),
        statement: TextColor.palette(STATEMENT_PALETTE_INDEX),
        expression: TextColor.palette(EXPRESSION_PALETTE_INDEX),
        unknown: TextColor.palette(UNKNOWN_PALETTE_INDEX),
    },
    headerText: TextColor.BRIGHT_WHITE,
    badge: TextColor.BRIGHT_YELLOW,
    paddingX: NO_PADDING,
    pinGap: PIN_GAP_CELLS,
    wires: {
        exec: TextColor.BRIGHT_WHITE,
        byType: {
            number: TextColor.BRIGHT_GREEN,
            integer: TextColor.CYAN,
            boolean: TextColor.BRIGHT_RED,
            string: TextColor.MAGENTA,
            vec2: TextColor.YELLOW,
            vec3: TextColor.BRIGHT_YELLOW,
            entity: TextColor.BRIGHT_BLUE,
            pendingEntity: TextColor.BLUE,
        },
        asset: TextColor.palette(ASSET_PALETTE_INDEX),
        other: TextColor.WHITE,
        execThickness: ONE_CELL_LINE,
        dataThickness: ONE_CELL_LINE,
        selectedThickness: ONE_CELL_LINE,
    },
    selection: TextColor.palette(SELECTION_PALETTE_INDEX),
    problem: TextColor.RED,
    warning: TextColor.palette(WARNING_PALETTE_INDEX),
    outlinesOrNone: undefined,
    glyphsOrNone: {exec: "▶", openExec: "▷", data: "●", openData: "○"},
    markersOrNone: undefined,
    debug: {
        ran: TextColor.palette(RAN_PALETTE_INDEX),
        hit: TextColor.palette(HIT_PALETTE_INDEX),
        breakpoint: TextColor.palette(BREAKPOINT_PALETTE_INDEX),
        value: TextColor.palette(VALUE_PALETTE_INDEX),
        unlitWire: TextColor.palette(UNLIT_WIRE_PALETTE_INDEX),
        litWireExtraThickness: NO_EXTRA_THICKNESS,
        breakpointGlyphOrNone: "● ",
        breakpointMarkerOrNone: undefined,
    },
    details: {labelColumns: DETAILS_LABEL_COLUMNS, sectionGap: DETAILS_SECTION_GAP_ROWS, buttonShape: "plain"},
};
