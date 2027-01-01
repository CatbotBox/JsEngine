import type {CommandState} from "../../model/commandRegistry";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {DEFAULT_HANDLE_MODES, HANDLE_POSITION_LABELS, HANDLE_ROTATION_LABELS} from "../../model/handleModes";
import type {HandleModes} from "../../model/handleModes";
import {PAINT_MODES} from "../../model/tilePaint";
import {PAUSE_COMMAND_ID, PLAY_COMMAND_ID, STEP_COMMAND_ID} from "../../model/playModeRules";
import {
    GAME_VIEW_OPTION_BUTTON_TEXT,
    GAME_VIEW_OPTION_HINTS,
    HANDLE_POSITION_HINT,
    HANDLE_ROTATION_HINT,
    PAUSE_HINT,
    PLAY_HINT,
    SNAP_HINT,
    STEP_HINT,
    PAINT_MODE_HINTS,
    TOOL_HINTS,
} from "../../model/toolbarTexts";

export const HANDLE_POSITION_COMMAND_ID = "tools.togglePivotCenter";
export const HANDLE_ROTATION_COMMAND_ID = "tools.toggleLocalGlobal";

const TOOLBAR_HINTS: ReadonlyMap<string, string> = new Map([
    ["tools.hand", TOOL_HINTS.hand],
    ["tools.move", TOOL_HINTS.move],
    ["tools.rotate", TOOL_HINTS.rotate],
    ["tools.scale", TOOL_HINTS.scale],
    ["tools.paint", TOOL_HINTS.paint],
    ...PAINT_MODES.map(mode => [`tiles.${mode}`, PAINT_MODE_HINTS[mode]] as const),
    [HANDLE_POSITION_COMMAND_ID, HANDLE_POSITION_HINT],
    [HANDLE_ROTATION_COMMAND_ID, HANDLE_ROTATION_HINT],
    ["tools.toggleSnap", SNAP_HINT],
    [PLAY_COMMAND_ID, PLAY_HINT],
    [PAUSE_COMMAND_ID, PAUSE_HINT],
    [STEP_COMMAND_ID, STEP_HINT],
    ["view.maximizeOnPlay", GAME_VIEW_OPTION_HINTS.maximizeOnPlay],
    ["view.stats", GAME_VIEW_OPTION_HINTS.stats],
]);

const FIXED_TEXTS: ReadonlyMap<string, string> = new Map([
    ["view.maximizeOnPlay", GAME_VIEW_OPTION_BUTTON_TEXT.maximizeOnPlay],
    ["view.stats", GAME_VIEW_OPTION_BUTTON_TEXT.stats],
]);

export function toolbarHintOf(commandId: string): string | undefined {
    return TOOLBAR_HINTS.get(commandId);
}

export function toolbarTextOf(commandId: string, state: CommandState, workspaceOrNone: EditorWorkspace | undefined): string {
    const modes: HandleModes = workspaceOrNone?.handleModes ?? DEFAULT_HANDLE_MODES;
    if (commandId === HANDLE_POSITION_COMMAND_ID) return HANDLE_POSITION_LABELS[modes.position];
    if (commandId === HANDLE_ROTATION_COMMAND_ID) return HANDLE_ROTATION_LABELS[modes.rotation];
    return FIXED_TEXTS.get(commandId) ?? state.label;
}
