import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import {changedPathsOfKind} from "./editorWorkspace";
import type {EditorWorkspace} from "./editorWorkspace";
import type {FileMove} from "../project/projectFileMoves";
import type {ProjectFileChange} from "../project/projectFileSystem";
import {normalizeProjectPath} from "./projectFiles";

const NO_MOVES: readonly FileMove[] = [];

export function reactToChangedFiles(workspace: EditorWorkspace, {paths, moves = NO_MOVES}: ProjectFileChange): void {
    for (const {from, to} of moves) workspace.fileMoved(from, to);
    const changed = paths.map(normalizeProjectPath), sceneFiles = [...changedPathsOfKind(changed, "scene"), ...changedPathsOfKind(changed, "prefab")];
    if (moves.length > 0) void workspace.run(() => workspace.scenes.updatedOnDisk(sceneFiles));
    else for (const path of sceneFiles) void workspace.scenes.fileChangedOnDisk(path);
    if (changed.includes(PROJECT_MANIFEST_FILE)) void workspace.scenes.manifestChanged();
    void workspace.updateInstancesOf(changedPathsOfKind(paths, "prefab"));
    void workspace.reloadDataAssets(paths);
    void workspace.reloadPrefabs(paths);
}
