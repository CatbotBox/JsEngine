import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {clipboardCorner, clipboardTextOf, DUPLICATE_OFFSET, parseBlueprintClipboard, withPastedNodes} from "./blueprintClipboard";
import type {BlueprintPoint} from "./blueprintGeometry";
import {nodeIdsOf} from "./blueprintGraphJson";
import {withoutLink} from "./blueprintLinkEdits";
import {withoutNodes} from "./blueprintNodeEdits";
import {NO_BLUEPRINT_SELECTION, nodeSelection} from "./blueprintSelection";

export const DELETE_NODES_LABEL = "Delete Nodes";
export const DELETE_LINK_LABEL = "Delete Link";
export const PASTE_LABEL = "Paste Nodes";
export const DUPLICATE_LABEL = "Duplicate Nodes";

export function hasSelection(editor: BlueprintGraphEditing): boolean {
    return editor.selection.nodes.length > 0 || editor.selection.link !== undefined;
}

export function deleteSelection(editor: BlueprintGraphEditing): boolean {
    const {nodes, link} = editor.selection;
    if (link !== undefined) {
        const deleted = editor.apply(DELETE_LINK_LABEL, state => withoutLink(state, link));
        if (deleted) editor.select(NO_BLUEPRINT_SELECTION);
        return deleted;
    }
    if (nodes.length === 0) return false;
    return editor.apply(DELETE_NODES_LABEL, state => withoutNodes(state, new Set(nodes)));
}

export function selectAll(editor: BlueprintGraphEditing): void {
    const state = editor.state;
    if (state !== undefined) editor.select(nodeSelection([...nodeIdsOf(state)]));
}

export function copySelection(editor: BlueprintGraphEditing): string | undefined {
    const state = editor.state;
    return state === undefined ? undefined : clipboardTextOf(state, new Set(editor.selection.nodes));
}

function pasteAt(editor: BlueprintGraphEditing, label: string, text: string, corner: (copiedCorner: BlueprintPoint) => BlueprintPoint): boolean {
    const clipboard = parseBlueprintClipboard(text), state = editor.state;
    if (clipboard === undefined || state === undefined) return false;
    const pasted = withPastedNodes(state, clipboard, corner(clipboardCorner(clipboard)));
    if (!editor.apply(label, () => pasted.state)) return false;
    editor.select(nodeSelection(pasted.ids));
    return true;
}

export function pasteText(editor: BlueprintGraphEditing, text: string, cornerOrUndefinedForOffset: BlueprintPoint | undefined): boolean {
    return pasteAt(editor, PASTE_LABEL, text, copied => cornerOrUndefinedForOffset ?? {x: copied.x + DUPLICATE_OFFSET.x, y: copied.y + DUPLICATE_OFFSET.y});
}

export function duplicateSelection(editor: BlueprintGraphEditing): boolean {
    const text = copySelection(editor);
    return text !== undefined && pasteAt(editor, DUPLICATE_LABEL, text, copied => ({x: copied.x + DUPLICATE_OFFSET.x, y: copied.y + DUPLICATE_OFFSET.y}));
}
