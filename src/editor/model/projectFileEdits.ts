import {captureFileTree, FileExistenceCommand, FileMoveCommand, relocatedSnapshot, restoreFileTree, topmostPaths, treeSizeBytes} from "./fileUndo";
import type {FileMove, FileTreeSnapshot} from "./fileUndo";
import {baseNameOf, duplicatePaths, isAncestorFolder, joinProjectPath, normalizeProjectPath, parentFolderOf, renamedPath} from "./projectFiles";
import type {ProjectItemRef} from "./projectFiles";
import type {ProjectPanelState} from "./projectPanelState";

const BYTES_PER_MEGABYTE = 1024 * 1024;
const SINGLE_ITEM = 1;
const PRESENT_AFTER = true;
const ABSENT_AFTER = false;

export const MAX_UNDOABLE_DELETE_BYTES = 256 * BYTES_PER_MEGABYTE;
export const UNDOABLE_DELETE_TEXT = "Undo (Ctrl+Z) restores it.";
export const PERMANENT_DELETE_TEXT = "This cannot be undone.";
export const PLAYING_DELETE_REASON = "File changes made while the game runs are not undoable.";
export const TOO_LARGE_DELETE_REASON = `More than ${MAX_UNDOABLE_DELETE_BYTES / BYTES_PER_MEGABYTE} MB, so it is not kept for undo.`;
export const DELETE_TITLE = "Delete";

function itemCountText(count: number, single: string): string {
    return count === SINGLE_ITEM ? single : `${count} items`;
}

async function moveProjectFiles(panel: ProjectPanelState, label: string, moves: readonly FileMove[]): Promise<void> {
    const workspace = panel.workspace;
    const before = panel.selection;
    const done: FileMove[] = [];
    await workspace.run(async () => {
        try {
            for (const move of moves) {
                await workspace.files.rename(move.from, move.to);
                done.push(move);
            }
        } finally {
            if (done.length > 0) workspace.record(new FileMoveCommand(label, done));
        }
    });
    panel.followMoves(before, new Map(done.map(move => [move.from, move.to])));
    await panel.reload();
}

export async function renameProjectPath(panel: ProjectPanelState, path: string): Promise<void> {
    const folder = parentFolderOf(path);
    const current = baseNameOf(path);
    const name = await panel.services.prompts.askForText({
        title: "Rename", label: "New name", initialValue: current, confirmText: "Rename",
        validate: value => value.trim() === current ? undefined : panel.nameProblem(folder, value),
    });
    if (name === undefined || name.trim() === current) return;
    await moveProjectFiles(panel, "Rename", [{from: normalizeProjectPath(path), to: renamedPath(path, name)}]);
}

export async function moveProjectPathsInto(panel: ProjectPanelState, paths: readonly string[], folder: string): Promise<void> {
    const existing = panel.existingPaths();
    const moves: FileMove[] = [];
    for (const path of topmostPaths(paths)) {
        if (isAncestorFolder(path, folder) || parentFolderOf(path) === folder) continue;
        const target = joinProjectPath(folder, baseNameOf(path));
        if (existing.has(target)) {
            panel.workspace.notice("warn", `${target} already exists`);
            continue;
        }
        moves.push({from: path, to: target});
    }
    if (moves.length > 0) await moveProjectFiles(panel, moves.length === SINGLE_ITEM ? "Move" : `Move ${moves.length} items`, moves);
}

export async function duplicateProjectPaths(panel: ProjectPanelState, paths: readonly string[]): Promise<void> {
    const workspace = panel.workspace;
    const items = topmostPaths(paths).map((path): ProjectItemRef => ({path, kind: panel.kindOf(path)}));
    if (items.length === 0) return;
    const targets = duplicatePaths(panel.existingPaths(), items);
    const created: FileTreeSnapshot[] = [];
    await workspace.run(async () => {
        try {
            for (const [index, item] of items.entries()) {
                const copy = relocatedSnapshot(await captureFileTree(workspace.files, item.path), targets[index]);
                await restoreFileTree(workspace.files, copy);
                created.push(copy);
            }
        } finally {
            if (created.length > 0) workspace.record(new FileExistenceCommand(created.length === SINGLE_ITEM ? "Duplicate" : `Duplicate ${created.length} items`, created, PRESENT_AFTER));
        }
    });
    await panel.reload();
    const copies = created.map(tree => tree.path);
    if (copies.length > 0) panel.select({selected: copies, anchor: copies[copies.length - 1]});
}

export function deleteQuestion(targets: readonly string[], undoable: boolean, recording: boolean): string {
    const named = targets.length === SINGLE_ITEM ? targets[0] : `${targets.length} items (${targets.join(", ")})`;
    const consequence = undoable ? UNDOABLE_DELETE_TEXT : `${recording ? TOO_LARGE_DELETE_REASON : PLAYING_DELETE_REASON} ${PERMANENT_DELETE_TEXT}`;
    return `Delete ${named}? ${consequence}`;
}

export async function removeProjectPaths(panel: ProjectPanelState, paths: readonly string[]): Promise<void> {
    const workspace = panel.workspace;
    const targets = topmostPaths(paths);
    if (targets.length === 0) return;
    const bytes = targets.reduce((total, path) => total + treeSizeBytes(panel.entries, path), 0);
    const undoable = workspace.recording && bytes <= MAX_UNDOABLE_DELETE_BYTES;
    const confirmed = await panel.services.prompts.askForChoice({
        title: DELETE_TITLE,
        message: deleteQuestion(targets, undoable, workspace.recording),
        choices: [{label: DELETE_TITLE, value: true, primary: true}],
    });
    if (confirmed !== true) return;
    const removed: FileTreeSnapshot[] = [];
    await workspace.run(async () => {
        try {
            for (const path of targets) {
                const snapshot = undoable ? await captureFileTree(workspace.files, path) : undefined;
                await workspace.files.remove(path);
                if (snapshot !== undefined) removed.push(snapshot);
            }
        } finally {
            if (removed.length > 0) workspace.record(new FileExistenceCommand(`Delete ${itemCountText(removed.length, baseNameOf(removed[0].path))}`, removed, ABSENT_AFTER));
        }
    });
    panel.leaveRemovedFolders(targets);
    await panel.reload();
}
