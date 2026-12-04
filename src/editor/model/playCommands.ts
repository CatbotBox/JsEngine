import type {EditorMode} from "../editorProtocol";
import type {Command} from "./commandRegistry";
import type {EditorWorkspace} from "./editorWorkspace";
import {PAUSE_COMMAND_ID, PAUSE_LABEL, PLAY_COMMAND_ID, PLAY_LABEL, PLAY_SHORTCUT, playToggleLabel, STEP_COMMAND_ID, STEP_LABEL, worldStoppedReason} from "./playModeRules";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface PlayCommands {
    readonly play: Command<void>;
    readonly pause: Command<void>;
    readonly step: Command<void>;
    readonly previewTweens: Command<void>;
}

export interface PlayControls {
    readonly mode: EditorMode;
    readonly playProblem: string | undefined;
    readonly pauseProblem: string | undefined;
    readonly stepProblem: string | undefined;

    togglePlay(): void;

    togglePause(): void;

    step(): void;
}

export const PLAY_CATEGORY = "Play";
export const PREVIEW_TWEENS_LABEL = "Preview Tweens";
export const STOP_TWEEN_PREVIEW_LABEL = "Stop Preview";
export const NO_TWEEN_SELECTED_REASON = "Select an entity with a tween component to preview its tweens";
export const PREVIEW_WHILE_PLAYING_REASON = "Tweens preview only while editing; stop the game first";

const EDIT_MODE: EditorMode = "edit";
const PAUSED_MODE: EditorMode = "paused";

function tweenPreviewProblem(workspace: EditorWorkspace): string | undefined {
    if (workspace.mode !== EDIT_MODE) return PREVIEW_WHILE_PLAYING_REASON;
    if (workspace.tweenPreviewing) return undefined;
    return worldStoppedReason(workspace.worldStoppedError) ?? (workspace.selectionHasTween ? undefined : NO_TWEEN_SELECTED_REASON);
}

export function registerPlayCommands(scope: WorkspaceCommandScope, controls: () => PlayControls): PlayCommands {
    const registry = scope.registry;
    return {
        play: registry.add({
            id: PLAY_COMMAND_ID, category: PLAY_CATEGORY, label: PLAY_LABEL,
            labelFor: () => playToggleLabel(controls().mode),
            shortcuts: [PLAY_SHORTCUT],
            checked: () => controls().mode !== EDIT_MODE,
            disabledReason: () => controls().playProblem,
            run: () => controls().togglePlay(),
        }),
        pause: registry.add({
            id: PAUSE_COMMAND_ID, category: PLAY_CATEGORY, label: PAUSE_LABEL,
            checked: () => controls().mode === PAUSED_MODE,
            disabledReason: () => controls().pauseProblem,
            run: () => controls().togglePause(),
        }),
        step: registry.add({id: STEP_COMMAND_ID, category: PLAY_CATEGORY, label: STEP_LABEL, disabledReason: () => controls().stepProblem, run: () => controls().step()}),
        previewTweens: scope.action("tween.preview", PLAY_CATEGORY, PREVIEW_TWEENS_LABEL, workspace => void workspace.toggleTweenPreview(), {
            labelFor: () => scope.workspaceOrNone()?.tweenPreviewing === true ? STOP_TWEEN_PREVIEW_LABEL : PREVIEW_TWEENS_LABEL,
            shortcuts: ["Ctrl+Alt+P"],
            checked: () => scope.workspaceOrNone()?.tweenPreviewing === true,
            disabledReason: scope.whenOpen(tweenPreviewProblem),
            explainsWhenDisabled: () => scope.playing(),
        }),
    };
}
