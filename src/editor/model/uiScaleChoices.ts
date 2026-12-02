import {nearestZoomFactor, storedZoomFactor, ZOOM_FACTORS} from "../project/windowZoom";

export interface UiScaleChoice {
    readonly factor: number;
    readonly label: string;
}

export const UI_SCALE_STORAGE_KEY = "jsengine.editor.uiScale";

const PERCENT = 100;
const NOT_LISTED = -1;
const FIRST_CHOICE = 0;

export function uiScaleChoices(): UiScaleChoice[] {
    return ZOOM_FACTORS.map(factor => ({factor, label: `${Math.round(factor * PERCENT)}%`}));
}

export function uiScaleChoiceIndex(factor: number): number {
    const index = ZOOM_FACTORS.indexOf(nearestZoomFactor(factor));
    return index === NOT_LISTED ? FIRST_CHOICE : index;
}

export function storedUiScale(storedTextOrNull: string | null): number {
    return storedZoomFactor(storedTextOrNull ?? undefined);
}
