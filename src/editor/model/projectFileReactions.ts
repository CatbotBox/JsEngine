import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {EditorWorkspace} from "./editorWorkspace";
import {normalizeProjectPath, projectFileKind} from "./projectFiles";

export function reactToChangedFiles(workspace: EditorWorkspace, paths: readonly string[]): void {
    for (const path of paths) {
        const normalized = normalizeProjectPath(path);
        const kind = projectFileKind(normalized);
        if (kind === "prefab") {
            workspace.scenes.prefabChanged(normalized);
            void workspace.updateInstancesOf(normalized);
        }
        if (kind === "scene" || kind === "prefab") void workspace.scenes.fileChangedOnDisk(normalized);
        if (normalized === PROJECT_MANIFEST_FILE) void workspace.scenes.manifestChanged();
    }
    void workspace.reloadDataAssets(paths);
    void workspace.reloadPrefabs(paths);
}
