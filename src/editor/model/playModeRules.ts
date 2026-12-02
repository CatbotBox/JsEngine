import type {EditorMode, EditorPlayState} from "../editorProtocol";

export const PLAY_COMMAND_ID = "play.play";
export const PAUSE_COMMAND_ID = "play.pause";
export const STEP_COMMAND_ID = "play.step";
export const PLAY_LABEL = "Play";
export const STOP_LABEL = "Stop";
export const PAUSE_LABEL = "Pause";
export const STEP_LABEL = "Step";
export const PLAY_SHORTCUT = "Ctrl+P";

const EDIT_MODE: EditorMode = "edit";
const MODE_LABELS: Readonly<Record<EditorMode, string>> = {edit: "Editing", play: "Playing", paused: "Paused"};

export function playToggleTarget(mode: EditorMode): EditorMode {
    return mode === EDIT_MODE ? "play" : EDIT_MODE;
}

export function pauseToggleTarget(mode: EditorMode): EditorMode {
    return mode === "paused" ? "play" : "paused";
}

export function playToggleLabel(mode: EditorMode): string {
    return mode === EDIT_MODE ? PLAY_LABEL : STOP_LABEL;
}

export function playStateText(state: EditorPlayState): string {
    return state.mode === EDIT_MODE ? MODE_LABELS.edit : `${MODE_LABELS[state.mode]} (tick ${state.gameplayTicks})`;
}

export function worldStoppedText(error: string): string {
    return `World stopped: ${error}`;
}

export function worldStoppedReason(errorOrNull: string | null): string | undefined {
    return errorOrNull === null ? undefined : `${worldStoppedText(errorOrNull)}. Load a scene to reset it.`;
}

export function playToggleProblem(mode: EditorMode, worldStoppedErrorOrNull: string | null): string | undefined {
    return mode === EDIT_MODE ? worldStoppedReason(worldStoppedErrorOrNull) : undefined;
}
