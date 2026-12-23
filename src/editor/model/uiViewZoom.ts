import {UNZOOMED_PAN} from "./uiViewPlacement";

export type UiViewZoomAction = "in" | "out" | "actual" | "fit";

export const UI_VIEW_ZOOM_ACTIONS: readonly UiViewZoomAction[] = ["out", "actual", "in", "fit"];
export const MIN_UI_VIEW_ZOOM = 0.1;
export const MAX_UI_VIEW_ZOOM = 8;
export const UI_VIEW_ZOOM_STEP = 1.25;

const ACTUAL_SIZE = UNZOOMED_PAN.zoom;
const PERCENT = 100;

export function uiViewZoomAfter(zoom: number, notches: number): number {
    const wanted = Math.min(MAX_UI_VIEW_ZOOM, Math.max(MIN_UI_VIEW_ZOOM, zoom * UI_VIEW_ZOOM_STEP ** notches));
    const passesActualSize = (zoom - ACTUAL_SIZE) * (wanted - ACTUAL_SIZE) < 0;
    return passesActualSize ? ACTUAL_SIZE : wanted;
}

export function uiViewZoomText(zoom: number): string {
    return `${Math.round(zoom * PERCENT)}%`;
}
