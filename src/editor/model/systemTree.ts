import type {EditorSystemNode, EditorSystemRunState} from "../editorProtocol";

export type SystemStateText = "running" | "idle" | "disabled" | "paused while editing";

export const AVERAGE_MS_DECIMALS = 2;
export const NO_TIMING_TEXT = "—";
export const RUNNING_STATE_TEXT: SystemStateText = "running";
export const SYSTEMS_LOADING_TEXT = "Loading…";
export const NO_SYSTEMS_TEXT = "This world has no systems.";

const MAX_NAMED_SYSTEMS = 3;
const NAME_SEPARATOR = ", ";
const CHILD_DEPTH_STEP = 1;

export function systemTreePlaceholderText(tree: readonly EditorSystemNode[] | undefined): string | undefined {
    if (tree === undefined) return SYSTEMS_LOADING_TEXT;
    return tree.length === 0 ? NO_SYSTEMS_TEXT : undefined;
}

export function isRunningSystem(state: EditorSystemRunState): boolean {
    return systemStateText(state) === RUNNING_STATE_TEXT;
}

export function systemRowLabel(node: Pick<EditorSystemNode, "name" | "rerunOf">): string {
    return node.rerunOf === undefined ? node.name : rerunLabelText(node.rerunOf);
}

export function systemStateText(state: EditorSystemRunState): SystemStateText {
    if (!state.enabled) return "disabled";
    if (state.suspendedWhileEditing) return "paused while editing";
    return state.running ? "running" : "idle";
}

export function unorderedWarningText(node: Pick<EditorSystemNode, "unorderedWith">): string | undefined {
    const others = node.unorderedWith;
    if (others === undefined) return undefined;
    const named = others.slice(0, MAX_NAMED_SYSTEMS).join(NAME_SEPARATOR), unnamed = others.length - MAX_NAMED_SYSTEMS;
    return `No stated order with ${named}${unnamed > 0 ? ` and ${unnamed} more` : ""}`;
}

export function averageMsText(averageMs: number | undefined): string {
    return averageMs === undefined ? NO_TIMING_TEXT : `${averageMs.toFixed(AVERAGE_MS_DECIMALS)} ms`;
}

export function directChildNames(nodes: readonly EditorSystemNode[], groupName: string): string[] {
    const index = nodes.findIndex(node => node.name === groupName);
    if (index < 0) return [];
    const childDepth = nodes[index].depth + CHILD_DEPTH_STEP;
    const names: string[] = [];
    for (let after = index + 1; after < nodes.length && nodes[after].depth >= childDepth; after++) {
        if (nodes[after].depth === childDepth) names.push(nodes[after].name);
    }
    return names;
}

export function systemKindText(system: Pick<EditorSystemNode, "isGroup" | "rerunOf">): string {
    if (system.rerunOf !== undefined) return `Rerun of ${system.rerunOf}`;
    return system.isGroup ? "Group" : "System";
}

export function rerunLabelText(groupName: string): string {
    return `↻ ${groupName}`;
}
