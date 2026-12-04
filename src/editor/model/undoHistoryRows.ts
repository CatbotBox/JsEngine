import type {HistoryStepState} from "../project/editorUiHooks";
import type {UndoHistory} from "./undoStack";

export interface UndoHistoryRow {
    readonly depth: number;
    readonly label: string;
    readonly state: HistoryStepState;
    readonly title: string;
}

export const INITIAL_STATE_LABEL = "Initial state";

const STEP_TITLES: Readonly<Record<HistoryStepState, string>> = {
    current: "The scene is at this step",
    done: "Undo back to this step",
    undone: "Redo up to this step",
};

export function currentHistoryDepth(history: UndoHistory): number {
    return history.doneOldestFirst.length;
}

function stepStateOf(depth: number, currentDepth: number): HistoryStepState {
    if (depth === currentDepth) return "current";
    return depth > currentDepth ? "undone" : "done";
}

export function undoHistoryRows(history: UndoHistory): UndoHistoryRow[] {
    const currentDepth = currentHistoryDepth(history);
    const labels = [INITIAL_STATE_LABEL, ...history.doneOldestFirst, ...history.undoneNextFirst];
    return labels.map((label, depth) => {
        const state = stepStateOf(depth, currentDepth);
        return {depth, label, state, title: STEP_TITLES[state]};
    });
}
