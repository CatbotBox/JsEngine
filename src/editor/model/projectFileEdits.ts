import type {ProjectFileUses} from "../project/projectFileUses";
import {filePathsOf, movesTo, withAssetsOfSettings, withSettingsFiles} from "./assetSettingsFiles";
import {captureFileTree, FileExistenceCommand, FileMoveCommand, relocatedSnapshot, restoreFileTree, treeSizeBytes} from "./fileUndo";
import type {FileMove, FileTreeSnapshot} from "./fileUndo";
import {usedByList} from "./fileUseTexts";
import {baseNameOf, duplicatePaths, isAncestorFolder, joinProjectPath, parentFolderOf, renamedPath} from "./projectFiles";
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
    const before = panel.selection, inspected = workspace.inspectedFile;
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
    const renamed = new Map(done.map(move => [move.from, move.to]));
    panel.followMoves(before, renamed);
    await panel.reload();
    const inspectedNow = inspected === undefined ? undefined : renamed.get(inspected.path);
    if (inspectedNow !== undefined && workspace.inspectedFile === undefined) workspace.inspectFile(panel.fileEntry(inspectedNow));
}

export async function renameProjectPath(panel: ProjectPanelState, path: string): Promise<void> {
    const folder = parentFolderOf(path);
    const current = baseNameOf(path);
    const [renamed] = withSettingsFiles([path], panel.existingPaths());
    const problem = (value: string): string | undefined => movesTo(value.trim(), renamed).map(move => panel.nameProblem(folder, move.to)).find(each => each !== undefined);
    const name = await panel.services.prompts.askForText({
        title: "Rename", label: "New name", initialValue: current, confirmText: "Rename",
        validate: value => value.trim() === current ? undefined : problem(value),
    });
    if (name === undefined || name.trim() === current) return;
    await moveProjectFiles(panel, "Rename", movesTo(renamedPath(path, name), renamed));
}

export async function moveProjectPathsInto(panel: ProjectPanelState, paths: readonly string[], folder: string): Promise<void> {
    const existing = panel.existingPaths();
    const movedItems: (readonly FileMove[])[] = [];
    for (const item of withSettingsFiles(paths, existing)) {
        if (isAncestorFolder(item.path, folder) || parentFolderOf(item.path) === folder) continue;
        const moves = movesTo(joinProjectPath(folder, baseNameOf(item.path)), item), taken = moves.find(move => existing.has(move.to));
        if (taken === undefined) movedItems.push(moves);
        else panel.workspace.notice("warn", `${taken.to} already exists`);
    }
    if (movedItems.length > 0) await moveProjectFiles(panel, movedItems.length === SINGLE_ITEM ? "Move" : `Move ${movedItems.length} items`, movedItems.flat());
}

function holdsNoOtherProject(panel: ProjectPanelState, path: string): boolean {
    const inner = panel.entries.find(entry => entry.isOtherProject === true && isAncestorFolder(path, entry.path));
    if (inner !== undefined) panel.workspace.notice("warn", `${path} is not duplicated: ${inner.path} is another project`);
    return inner === undefined;
}

export async function duplicateProjectPaths(panel: ProjectPanelState, paths: readonly string[]): Promise<void> {
    const workspace = panel.workspace;
    const existing = panel.existingPaths(), items = withSettingsFiles(paths, existing).filter(item => holdsNoOtherProject(panel, item.path));
    if (items.length === 0) return;
    const targets = duplicatePaths(withAssetsOfSettings(existing), items.map((item): ProjectItemRef => ({path: item.path, kind: panel.kindOf(item.path)})));
    const created: FileTreeSnapshot[] = [];
    await workspace.run(async () => {
        try {
            for (const {from, to} of items.flatMap((item, index) => movesTo(targets[index], item))) {
                const copy = relocatedSnapshot(await captureFileTree(workspace.files, from), to);
                await restoreFileTree(workspace.files, copy);
                created.push(copy);
            }
        } finally {
            if (created.length > 0) workspace.record(new FileExistenceCommand(items.length === SINGLE_ITEM ? "Duplicate" : `Duplicate ${items.length} items`, created, PRESENT_AFTER));
        }
    });
    await panel.reload();
    const createdPaths = new Set(created.map(tree => tree.path)), copies = targets.filter(target => createdPaths.has(target));
    if (copies.length > 0) panel.select({selected: copies, anchor: copies[copies.length - 1]});
}

export function deleteQuestion(targets: readonly string[], undoable: boolean, recording: boolean): string {
    const named = targets.length === SINGLE_ITEM ? targets[0] : `${targets.length} items (${targets.join(", ")})`;
    const consequence = undoable ? UNDOABLE_DELETE_TEXT : `${recording ? TOO_LARGE_DELETE_REASON : PLAYING_DELETE_REASON} ${PERMANENT_DELETE_TEXT}`;
    return `Delete ${named}? ${consequence}`;
}

function usesOutside({dataFiles, codeLines}: ProjectFileUses, removed: readonly string[]): ProjectFileUses {
    const stays = (path: string): boolean => !removed.some(each => isAncestorFolder(each, path));
    return {dataFiles: dataFiles.filter(stays), codeLines: codeLines.filter(({path}) => stays(path))};
}

export async function removeProjectPaths(panel: ProjectPanelState, paths: readonly string[]): Promise<void> {
    const workspace = panel.workspace;
    const items = withSettingsFiles(paths, panel.existingPaths()), targets = items.flatMap(filePathsOf);
    if (targets.length === 0) return;
    const uses = await workspace.run(() => workspace.session.files.usesOf(targets));
    if (uses === undefined) return;
    const bytes = targets.reduce((total, path) => total + treeSizeBytes(panel.entries, path), 0);
    const undoable = workspace.recording && bytes <= MAX_UNDOABLE_DELETE_BYTES;
    const confirmed = await panel.services.prompts.askForChoice({
        title: DELETE_TITLE,
        message: deleteQuestion(targets, undoable, workspace.recording),
        list: usedByList(usesOutside(uses, targets)),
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
            if (removed.length > 0) workspace.record(new FileExistenceCommand(`Delete ${itemCountText(items.length, baseNameOf(removed[0].path))}`, removed, ABSENT_AFTER));
        }
    });
    panel.leaveRemovedFolders(targets);
    await panel.reload();
}
