import {SNAP_KIND_LABELS} from "./snapSteps";
import type {SnapKind} from "./snapSteps";

export const PREFERENCES_TITLE = "Preferences";
export const UI_SCALE_LABEL = "UI scale";
export const SNAP_NOTE = "Snap steps used while snapping is on (the toolbar's Snap button; Ctrl flips it during a handle drag).";
export const SNAP_WAITING_NOTE = "Snap steps can be set once the game is connected.";
export const CLOSE_TEXT = "Close";

export function snapStepLabel(kind: SnapKind): string {
    return `${SNAP_KIND_LABELS[kind]} step`;
}
