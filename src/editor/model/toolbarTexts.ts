import type {CommandState} from "./commandRegistry";
import type {EditorTool} from "./editorTools";
import type {GameViewOption} from "./gameViewOptions";
import type {PaintMode} from "./tilePaint";

export const HANDLE_POSITION_HINT = "where the handles sit: the primary selection's pivot or the selection's bounds centre";
export const HANDLE_ROTATION_HINT = "which way the move handles point: along the primary selection's rotation (Local) or along the world axes (Global)";
export const SNAP_HINT = "moves land on the grid, rotation on angle steps and scale on scale steps; hold Ctrl while dragging to flip it for that drag";
export const SNAP_STEPS_TEXT = "Steps";
export const SNAP_STEPS_TITLE = "Choose the move, rotate and scale snap steps";
export const PLAY_HINT = "press again to stop and restore the scene";
export const PAUSE_HINT = "pause or resume gameplay";
export const STEP_HINT = "run one gameplay tick";
export const TARGET_TITLE = "The target the Scene and Game views simulate, both through one renderer (?backend= in the page address overrides it when the editor opens)";
export const ASPECT_TITLE = "The Game view's aspect ratio";
export const BLUEPRINT_GRAPH_TITLE = "The graph the blueprint canvas shows: the event graph or one of the blueprint's functions";
export const DROPDOWN_ARROW = "▾";
export const GAME_VIEW_OPTION_BUTTON_TEXT: Readonly<Record<GameViewOption, string>> = {maximizeOnPlay: "Maximize", stats: "Stats"};
export const GAME_VIEW_OPTION_HINTS: Readonly<Record<GameViewOption, string>> = {
    maximizeOnPlay: "hide the other panels while the game plays",
    stats: "show ticks per second, tick time, entity count and viewport size over the Game view",
};
export const PAINT_MODE_HINTS: Readonly<Record<PaintMode, string>> = {
    brush: "drag to paint the chosen tile; past the edge the map grows",
    eraser: "drag to take tiles away",
    rectangle: "drag from corner to corner to fill a rectangle; past the edge the map grows",
    fill: "click to replace all connected tiles of one kind",
};
export const TOOL_HINTS: Readonly<Record<EditorTool, string>> = {
    hand: "Drag to pan the Scene view",
    move: "Drag the selection or its axis handles to move it (Ctrl flips snapping)",
    rotate: "Drag the ring to rotate about the view axis (Ctrl flips snapping)",
    scale: "Drag the axis handles or the centre to scale (Ctrl flips snapping)",
    paint: "Paint the tiles of the selected tile map (Alt+click picks up a tile)",
};

const NO_TEXT = "";

export function commandTitle(state: CommandState, hint?: string): string {
    if (state.reason !== undefined) return `${state.label}: ${state.reason}`;
    const shortcut = state.shortcutText === undefined ? NO_TEXT : ` (${state.shortcutText})`;
    return `${state.label}${shortcut}${hint === undefined ? NO_TEXT : `: ${hint}`}`;
}

export function dropdownText(text: string): string {
    return `${text} ${DROPDOWN_ARROW}`;
}
