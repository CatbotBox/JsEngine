import {AUDIO_PREVIEW_HOOK} from "../project/editorUiHooks";
import type {AudioPreviewState} from "../project/editorUiHooks";
import type {AudioClipPreview} from "../model/audioClipPreview";
import {createButton} from "./dom";

export interface AudioPreviewButton {
    readonly element: HTMLButtonElement;

    show(path: string | undefined): void;
}

interface ShownClip {
    path: string | undefined;
}

const PLAY_TEXT = "▶";
const STOP_TEXT = "■";
const NO_CLIP_TITLE = "Choose a clip to preview it";
const ARIA_PRESSED = "aria-pressed";

function isSounding(state: AudioPreviewState): boolean {
    return state === "loading" || state === "playing";
}

function titleOf(preview: AudioClipPreview, path: string, state: AudioPreviewState): string {
    switch (state) {
        case "failed":
            return `Cannot preview ${path}: ${preview.errorOf(path) ?? ""}`;
        case "idle":
            return `Preview ${path}`;
        default:
            return `Stop previewing ${path}`;
    }
}

function render(button: HTMLButtonElement, preview: AudioClipPreview, path: string | undefined): void {
    const state: AudioPreviewState = path === undefined ? "idle" : preview.stateOf(path);
    const sounding = isSounding(state);
    button.disabled = path === undefined;
    button.textContent = sounding ? STOP_TEXT : PLAY_TEXT;
    button.title = path === undefined ? NO_CLIP_TITLE : titleOf(preview, path, state);
    button.setAttribute(AUDIO_PREVIEW_HOOK, state);
    button.setAttribute(ARIA_PRESSED, String(sounding));
}

export function createAudioPreviewButton(document: Document, preview: AudioClipPreview, className: string): AudioPreviewButton {
    const shown: ShownClip = {path: undefined};
    const button = createButton(document, {
        className,
        text: PLAY_TEXT,
        title: NO_CLIP_TITLE,
        onClick: () => {
            if (shown.path !== undefined) preview.toggle(shown.path);
        },
    });
    const weakButton = new WeakRef(button);
    const unsubscribe = preview.onChange(() => {
        const live = weakButton.deref();
        if (live === undefined) unsubscribe();
        else render(live, preview, shown.path);
    });
    render(button, preview, shown.path);
    return {
        element: button,
        show: path => {
            shown.path = path;
            render(button, preview, path);
        },
    };
}
