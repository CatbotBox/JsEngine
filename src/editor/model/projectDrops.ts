import type {DragPayload} from "./editorWorkspace";
import {topmostPaths} from "./fileUndo";
import {isAncestorFolder, parentFolderOf} from "./projectFiles";
import type {ProjectFileKind} from "./projectFiles";

export function movedPathsFor(selection: readonly string[], path: string): readonly string[] {
    return selection.includes(path) ? topmostPaths(selection) : [path];
}

export function assetDragPayload(selection: readonly string[], path: string, fileKind: ProjectFileKind): DragPayload {
    return {kind: "asset", path, fileKind, movedPaths: movedPathsFor(selection, path)};
}

export function acceptsFolderDrop(drag: DragPayload, folder: string): boolean {
    if (drag.kind === "entities") return drag.entities.length > 0;
    return drag.movedPaths.some(path => !isAncestorFolder(path, folder) && parentFolderOf(path) !== folder);
}
