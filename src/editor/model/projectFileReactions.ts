import {PROJECT_MANIFEST_FILE} from "../../engine/project/projectManifest";
import type {EditorWorkspace} from "./editorWorkspace";
import {normalizeProjectPath, projectFileKind} from "./projectFiles";

export function reactToChangedFiles(workspace: EditorWorkspace, paths: readonly string[]): void {
    for (const path of paths) {
        const normalized = normalizeProjectPath(path);
        if (projectFileKind(normalized) === "prefab") {
            workspace.scenes.prefabChanged(normalized);
            void workspace.updateInstancesOf(normalized);
        }
        if (normalized === PROJECT_MANIFEST_FILE) void workspace.scenes.manifestChanged();
    }
    void workspace.reloadDataAssets(paths);
    void workspace.reloadPrefabs(paths);
}
