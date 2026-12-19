import type {TextColor} from "@jsengine/engine/rendering";
import type {BlueprintCanvasScale, BlueprintHitReach, BlueprintProblemSeverity, BlueprintTextMeasure} from "../../model/blueprints";

export type BlueprintNodeKind = "event" | "statement" | "expression" | "unknown";

export interface EditorAppBlueprintGlyphs {
    readonly exec: string;
    readonly openExec: string;
    readonly data: string;
    readonly openData: string;
}

export interface EditorAppBlueprintMarkers {
    readonly radiusX: number;
    readonly radiusY: number;
    readonly outlinePx: number;
    readonly filledPx: number;
}

export interface EditorAppBlueprintGrid {
    readonly minor: TextColor;
    readonly major: TextColor;
    readonly stepGraphUnits: number;
    readonly stepsPerMajor: number;
}

export interface EditorAppBlueprintOutlines {
    readonly gap: number;
    readonly thickness: number;
}

export interface EditorAppBlueprintWires {
    readonly exec: TextColor;
    readonly byType: Readonly<Record<string, TextColor>>;
    readonly asset: TextColor;
    readonly other: TextColor;
    readonly execThickness: number;
    readonly dataThickness: number;
    readonly selectedThickness: number;
}

export interface EditorAppBlueprintDebugLook {
    readonly ran: TextColor;
    readonly hit: TextColor;
    readonly breakpoint: TextColor;
    readonly value: TextColor;
    readonly unlitWire: TextColor;
    readonly litWireExtraThickness: number;
    readonly breakpointGlyphOrNone: string | undefined;
    readonly breakpointMarkerOrNone: EditorAppBlueprintMarkers | undefined;
}

export type EditorAppDetailsButtonShape = "framed" | "plain";

export interface EditorAppBlueprintDetailsLook {
    readonly labelColumns: number;
    readonly sectionGap: number;
    readonly buttonShape: EditorAppDetailsButtonShape;
}

export interface EditorAppBlueprintZoom {
    readonly steps: readonly number[];

    layerScale(level: number): number;

    shown(level: number, contentZoom: number): BlueprintCanvasScale;
}

export interface EditorAppBlueprintLook {
    readonly scale: BlueprintCanvasScale;
    readonly zoom: EditorAppBlueprintZoom;
    readonly measure: BlueprintTextMeasure;
    readonly placementStep: number;
    readonly reach: BlueprintHitReach;
    readonly clickSlop: number;
    readonly background: TextColor;
    readonly gridOrNone: EditorAppBlueprintGrid | undefined;
    readonly body: TextColor;
    readonly bodyOutlineOrNone: TextColor | undefined;
    readonly text: TextColor;
    readonly literal: TextColor;
    readonly headers: Readonly<Record<BlueprintNodeKind, TextColor>>;
    readonly headerText: TextColor;
    readonly badge: TextColor;
    readonly paddingX: number;
    readonly pinGap: number;
    readonly wires: EditorAppBlueprintWires;
    readonly selection: TextColor;
    readonly problem: TextColor;
    readonly warning: TextColor;
    readonly outlinesOrNone: EditorAppBlueprintOutlines | undefined;
    readonly glyphsOrNone: EditorAppBlueprintGlyphs | undefined;
    readonly markersOrNone: EditorAppBlueprintMarkers | undefined;
    readonly debug: EditorAppBlueprintDebugLook;
    readonly details: EditorAppBlueprintDetailsLook;
}

export function problemColorOf(look: Pick<EditorAppBlueprintLook, "problem" | "warning">, severity: BlueprintProblemSeverity): TextColor {
    return severity === "warning" ? look.warning : look.problem;
}
