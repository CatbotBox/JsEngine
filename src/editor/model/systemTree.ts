import type {EditorSystemNode, EditorSystemRunState} from "../editorProtocol";

export type SystemStateText = "running" | "idle" | "disabled" | "paused while editing";

export interface SystemTreeRow {
    readonly node: EditorSystemNode;
    readonly index: number;
    readonly hasChildren: boolean;
    readonly collapsed: boolean;
    readonly rerunTargetIndex?: number;
}

export const AVERAGE_MS_DECIMALS = 2;
export const NO_TIMING_TEXT = "—";

const NOTHING_HIDDEN = Number.POSITIVE_INFINITY;
const ROOT_DEPTH = 0;
const CHILD_DEPTH_STEP = 1;

export function systemStateText(state: EditorSystemRunState): SystemStateText {
    if (!state.enabled) return "disabled";
    if (state.suspendedWhileEditing) return "paused while editing";
    return state.running ? "running" : "idle";
}

export function averageMsText(averageMs: number | undefined): string {
    return averageMs === undefined ? NO_TIMING_TEXT : `${averageMs.toFixed(AVERAGE_MS_DECIMALS)} ms`;
}

function indexByName(nodes: readonly EditorSystemNode[]): Map<string, number> {
    const indices = new Map<string, number>();
    nodes.forEach((node, index) => indices.set(node.name, index));
    return indices;
}

export function systemTreeRows(nodes: readonly EditorSystemNode[], collapsedGroupNames: ReadonlySet<string>): SystemTreeRow[] {
    const indices = indexByName(nodes);
    const rows: SystemTreeRow[] = [];
    let hiddenBelowDepth = NOTHING_HIDDEN;
    nodes.forEach((node, index) => {
        if (node.depth > hiddenBelowDepth) return;
        hiddenBelowDepth = NOTHING_HIDDEN;
        const hasChildren = (nodes[index + 1]?.depth ?? node.depth) > node.depth;
        const collapsed = hasChildren && collapsedGroupNames.has(node.name);
        if (collapsed) hiddenBelowDepth = node.depth;
        const rerunTargetIndex = node.rerunOf === undefined ? undefined : indices.get(node.rerunOf);
        rows.push(rerunTargetIndex === undefined
            ? {node, index, hasChildren, collapsed}
            : {node, index, hasChildren, collapsed, rerunTargetIndex});
    });
    return rows;
}

export function enclosingGroupNames(nodes: readonly EditorSystemNode[], name: string): string[] {
    const index = nodes.findIndex(node => node.name === name);
    if (index < 0) return [];
    const names: string[] = [];
    let depth = nodes[index].depth;
    for (let before = index - 1; before >= 0 && depth > ROOT_DEPTH; before--) {
        if (nodes[before].depth >= depth) continue;
        depth = nodes[before].depth;
        names.unshift(nodes[before].name);
    }
    return names;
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

export function rerunTitleText(groupName: string): string {
    return `Updates ${groupName} again (conditional)`;
}
