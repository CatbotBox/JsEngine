import type {AudioClip} from "@jsengine/engine/audio";
import type {Component, Entity, World} from "@jsengine/engine/core";
import {UiInteractable, UiTooltip} from "@jsengine/engine/ui";
import {isPreviewSounding, UiAudioPreview, UiAudioPreviews} from "@jsengine/engine/ui/audio";
import {EditorAppAudioClips} from "./audioClips";
import {showDisabled, textOf} from "./dialogTree";
import {widgetOf} from "./inspectorDrawer";

export const NO_CLIP_TOOLTIP = "Choose a clip to preview it";
export const NO_SOUND_TOOLTIP = "This window cannot play sound";

const DISABLED = true;

export function audioPreviewParts(): Component[] {
    const preview = new UiAudioPreview();
    return [preview, textOf(preview.playText), Object.assign(new UiInteractable(), {disabled: DISABLED}), Object.assign(new UiTooltip(), {text: NO_CLIP_TOOLTIP})];
}

function previewTooltip(world: World, clip: AudioClip): string {
    const state = world.resources.getOrCreate(UiAudioPreviews).stateOf(world, clip), path = clip.sourcePath;
    if (state === "unavailable") return NO_SOUND_TOOLTIP;
    if (state === "failed") return `Cannot preview ${path}: ${clip.problem}`;
    return isPreviewSounding(state) ? `Stop previewing ${path}` : `Preview ${path}`;
}

export function showAudioPreview(world: World, button: Entity, pathOrNone: string | undefined): void {
    const preview = widgetOf(world, button, UiAudioPreview), tooltip = widgetOf(world, button, UiTooltip);
    if (preview === undefined || tooltip === undefined) return;
    const clip = pathOrNone === undefined ? undefined : world.resources.getOrCreate(EditorAppAudioClips).clip(world, pathOrNone);
    if (preview.clip !== clip) preview.clip = clip;
    const text = clip === undefined ? NO_CLIP_TOOLTIP : previewTooltip(world, clip);
    if (tooltip.text !== text) tooltip.text = text;
    showDisabled(world, button, clip === undefined || text === NO_SOUND_TOOLTIP);
}
