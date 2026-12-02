import type {World} from "@jsengine/engine/core";
import {activeRenderBackend} from "@jsengine/engine/rendering";
import {DEFAULT_UI_SCALE, UiDisplaySettings} from "@jsengine/engine/ui";
import {storedUiScale, UI_SCALE_STORAGE_KEY} from "../../model/uiScaleChoices";
import {zoomSettingsText} from "../../project/windowZoom";
import {editorAppStorageOf} from "./editorAppStorage";

export const CELLS_UI_SCALE_REASON = "The cells backend draws one UI unit per character cell, so the UI scale does not apply to it.";
export const APP_UI_SCALE_NOTE = "Scales the editor's engine-drawn UI, popups included; the editor remembers it for the next start.";

export function appliedUiScale(world: World): number {
    return world.resources.tryGet(UiDisplaySettings)?.scale ?? DEFAULT_UI_SCALE;
}

export function uiScaleUnavailableReason(world: World): string | undefined {
    return activeRenderBackend(world) === "cells" ? CELLS_UI_SCALE_REASON : undefined;
}

export function applyStoredUiScale(world: World): void {
    world.resources.getOrCreate(UiDisplaySettings).scale = storedUiScale(editorAppStorageOf(world).read(UI_SCALE_STORAGE_KEY));
}

export function setUiScalePreference(world: World, factor: number): void {
    world.resources.getOrCreate(UiDisplaySettings).scale = factor;
    editorAppStorageOf(world).write(UI_SCALE_STORAGE_KEY, zoomSettingsText(factor));
}
