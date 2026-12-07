import {HALF} from "../../engine/math/units";
import type {EditorUiBox} from "../editorProtocol";
import type {ScreenPoint} from "./viewProjection";

export interface UiViewExtent {
    readonly width: number;
    readonly height: number;
}

export interface UiViewPan {
    readonly zoom: number;
    readonly panX: number;
    readonly panY: number;
}

export interface UiScreenPlacement {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
    readonly zoom: number;
}

export interface UiScreenUnits {
    readonly left: number;
    readonly top: number;
    readonly unitX: number;
    readonly unitY: number;
}

export const UNZOOMED_PAN: UiViewPan = {zoom: 1, panX: 0, panY: 0};

export function isSizedExtent(extent: UiViewExtent | undefined): extent is UiViewExtent {
    return extent !== undefined && extent.width > 0 && extent.height > 0;
}

export function screenPlacementOf(panel: UiViewExtent, frame: UiViewExtent, pan: UiViewPan): UiScreenPlacement {
    const width = frame.width * pan.zoom, height = frame.height * pan.zoom;
    return {left: (panel.width - width) * HALF + pan.panX, top: (panel.height - height) * HALF + pan.panY, width, height, zoom: pan.zoom};
}

export function screenUnitsOf(placement: UiScreenPlacement, screen: UiViewExtent): UiScreenUnits | undefined {
    if (!isSizedExtent(screen) || !(placement.width > 0) || !(placement.height > 0)) return undefined;
    return {left: placement.left, top: placement.top, unitX: placement.width / screen.width, unitY: placement.height / screen.height};
}

export function fittingZoom(panel: UiViewExtent, frame: UiViewExtent): number {
    if (!isSizedExtent(frame) || !isSizedExtent(panel)) return UNZOOMED_PAN.zoom;
    return Math.min(panel.width / frame.width, panel.height / frame.height);
}

export function zoomedAbout(pan: UiViewPan, panel: UiViewExtent, frame: UiViewExtent, point: ScreenPoint, zoom: number): UiViewPan {
    const before = screenPlacementOf(panel, frame, pan);
    const fractionX = (point.x - before.left) / before.width, fractionY = (point.y - before.top) / before.height;
    const centred = screenPlacementOf(panel, frame, {zoom, panX: 0, panY: 0});
    return {zoom, panX: point.x - fractionX * centred.width - centred.left, panY: point.y - fractionY * centred.height - centred.top};
}

export function pannedBy(pan: UiViewPan, dx: number, dy: number): UiViewPan {
    return {...pan, panX: pan.panX + dx, panY: pan.panY + dy};
}

export function unitsAt(units: UiScreenUnits, point: ScreenPoint): ScreenPoint {
    return {x: (point.x - units.left) / units.unitX, y: (point.y - units.top) / units.unitY};
}

export function overlayPointAt(units: UiScreenUnits, point: ScreenPoint): ScreenPoint {
    return {x: units.left + point.x * units.unitX, y: units.top + point.y * units.unitY};
}

export function overlayBoxOf(units: UiScreenUnits, box: EditorUiBox): EditorUiBox {
    return {x: units.left + box.x * units.unitX, y: units.top + box.y * units.unitY, width: box.width * units.unitX, height: box.height * units.unitY};
}

export function unitDeltaOf(units: UiScreenUnits, from: ScreenPoint, to: ScreenPoint): ScreenPoint {
    return {x: (to.x - from.x) / units.unitX, y: (to.y - from.y) / units.unitY};
}
