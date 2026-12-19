import {TextColor} from "@jsengine/engine/rendering";
import {evenZoom, UNZOOMED} from "../../model/blueprints";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import {EDITOR_CSS_COLORS as css} from "./editorCssColors";
import {EDITOR_CSS_ROW_PX} from "./editorCssFont";
import {cssPxAcross, cssPxDown, EDITOR_CSS_UNIT_PX} from "./editorCssLengths";

const EXACT_PLACEMENT = 0;
const TITLE_MARGIN_CHARACTERS = 3;
const PIN_LABELS_MARGIN_CHARACTERS = 6;
const PIN_REACH_UNITS = 1.2;
const WIRE_REACH_UNITS = 0.5;
const CLICK_SLOP_UNITS = 0.5;
const GRID_STEP_PX = 16;
const GRID_STEPS_PER_MAJOR = 8;
const NODE_PADDING_PX = 12;
const PIN_GAP_PX = 4;
const EXEC_WIRE_PX = 3;
const DATA_WIRE_PX = 2;
const SELECTED_WIRE_PX = 4;
const OUTLINE_GAP_UNITS = 0;
const OUTLINE_PX = 2;
const PIN_MARKER_RADIUS_PX = 5;
const MARKER_OUTLINE_PX = 2;
const BREAKPOINT_RADIUS_PX = 6;
const LIT_WIRE_EXTRA_PX = 1;
const BRIGHT_TEXT = TextColor.packedRgb(0xf0f4fa);
const DETAILS_LABEL_PX = 110;
const DETAILS_SECTION_GAP_PX = 10;
const ZOOM_STEPS = [0.25, 0.375, 0.5, 0.625, 0.75, 0.875, UNZOOMED, 1.25, 1.5, 1.75, 2];

export const WINDOW_BLUEPRINT_LOOK: EditorAppBlueprintLook = {
    scale: {x: 1 / EDITOR_CSS_UNIT_PX, y: 1 / EDITOR_CSS_ROW_PX},
    zoom: {steps: ZOOM_STEPS, layerScale: level => level, shown: (_level, contentZoom) => evenZoom(contentZoom)},
    measure: {graphUnitsPerCharacter: EDITOR_CSS_UNIT_PX, titleMarginCharacters: TITLE_MARGIN_CHARACTERS, pinLabelsMarginCharacters: PIN_LABELS_MARGIN_CHARACTERS},
    placementStep: EXACT_PLACEMENT,
    reach: {pin: PIN_REACH_UNITS, wire: WIRE_REACH_UNITS},
    clickSlop: CLICK_SLOP_UNITS,
    background: css.background,
    gridOrNone: {minor: TextColor.packedRgb(0x0c111a), major: TextColor.packedRgb(0x151d29), stepGraphUnits: GRID_STEP_PX, stepsPerMajor: GRID_STEPS_PER_MAJOR},
    body: css.panelRaised,
    bodyOutlineOrNone: css.border,
    text: css.text,
    literal: css.muted,
    headers: {
        event: TextColor.packedRgb(0x7d2b2b),
        statement: TextColor.packedRgb(0x1f4a75),
        expression: TextColor.packedRgb(0x2b5a39),
        unknown: TextColor.packedRgb(0x3a4250),
    },
    headerText: BRIGHT_TEXT,
    badge: TextColor.packedRgb(0xffd58a),
    paddingX: cssPxAcross(NODE_PADDING_PX),
    pinGap: cssPxAcross(PIN_GAP_PX),
    wires: {
        exec: BRIGHT_TEXT,
        byType: {
            number: TextColor.packedRgb(0x8fd16a),
            integer: TextColor.packedRgb(0x3fc7b5),
            boolean: TextColor.packedRgb(0xe05a5a),
            string: TextColor.packedRgb(0xe07ae6),
            vec2: TextColor.packedRgb(0xf2d45c),
            vec3: TextColor.packedRgb(0xf2b33d),
            entity: TextColor.packedRgb(0x5aa8ff),
            pendingEntity: TextColor.packedRgb(0x8c96ff),
        },
        asset: TextColor.packedRgb(0xff9d4d),
        other: css.muted,
        execThickness: EXEC_WIRE_PX,
        dataThickness: DATA_WIRE_PX,
        selectedThickness: SELECTED_WIRE_PX,
    },
    selection: TextColor.packedRgb(0xffb347),
    problem: css.danger,
    warning: TextColor.packedRgb(0xffe14d),
    outlinesOrNone: {gap: OUTLINE_GAP_UNITS, thickness: OUTLINE_PX},
    glyphsOrNone: undefined,
    markersOrNone: {radiusX: cssPxAcross(PIN_MARKER_RADIUS_PX), radiusY: cssPxDown(PIN_MARKER_RADIUS_PX), outlinePx: MARKER_OUTLINE_PX, filledPx: PIN_MARKER_RADIUS_PX},
    debug: {
        ran: TextColor.packedRgb(0x4cc38a),
        hit: TextColor.packedRgb(0xc77dff),
        breakpoint: TextColor.packedRgb(0xe5484d),
        value: TextColor.packedRgb(0xffd58a),
        unlitWire: TextColor.packedRgb(0x3a4250),
        litWireExtraThickness: LIT_WIRE_EXTRA_PX,
        breakpointGlyphOrNone: undefined,
        breakpointMarkerOrNone: {radiusX: cssPxAcross(BREAKPOINT_RADIUS_PX), radiusY: cssPxDown(BREAKPOINT_RADIUS_PX), outlinePx: MARKER_OUTLINE_PX, filledPx: BREAKPOINT_RADIUS_PX},
    },
    details: {labelColumns: cssPxAcross(DETAILS_LABEL_PX), sectionGap: cssPxDown(DETAILS_SECTION_GAP_PX), buttonShape: "framed"},
};
