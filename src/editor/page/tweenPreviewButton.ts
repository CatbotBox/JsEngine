import type {EditorMode} from "../editorProtocol";
import {commandTitle} from "../model/toolbarTexts";
import type {CommandState} from "../model/commandRegistry";

export const PREVIEW_BUTTON_TEXT = "Preview";
export const STOP_PREVIEW_BUTTON_TEXT = "Stop Preview";
export const PREVIEW_BUTTON_HINT = "play the selection's tweens in the Scene view, then restore the scene";

export interface TweenPreviewButtonInputs {
    readonly mode: EditorMode;
    readonly previewing: boolean;
    readonly selectionHasTween: boolean;
    readonly command: CommandState;
}

export interface TweenPreviewButtonView {
    readonly hidden: boolean;
    readonly text: string;
    readonly pressed: boolean;
    readonly disabled: boolean;
    readonly title: string;
}

export function tweenPreviewButtonView(inputs: TweenPreviewButtonInputs): TweenPreviewButtonView {
    return {
        hidden: inputs.mode !== "edit" || !(inputs.previewing || inputs.selectionHasTween),
        text: inputs.previewing ? STOP_PREVIEW_BUTTON_TEXT : PREVIEW_BUTTON_TEXT,
        pressed: inputs.previewing,
        disabled: !inputs.command.enabled,
        title: commandTitle(inputs.command, PREVIEW_BUTTON_HINT),
    };
}
