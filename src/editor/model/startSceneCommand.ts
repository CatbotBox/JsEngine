import type {Command} from "./commandRegistry";
import {normalizeProjectPath, projectFileKind} from "./projectFiles";
import type {SceneDocuments} from "./sceneDocuments";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export const FILE_CATEGORY = "File";
export const UNSAVED_START_SCENE_REASON = "Save the scene first; the start scene is a file";
export const PREFAB_START_SCENE_REASON = "A prefab cannot be the start scene";
export const ALREADY_START_SCENE_REASON = "Already the start scene";
export const NOT_A_SCENE_REASON = "Only a scene file opens as a scene";

function startSceneTarget(scenes: SceneDocuments): string | undefined {
    if (scenes.activeTab.kind !== "scene") return undefined;
    return scenes.activeEntry()?.path ?? undefined;
}

function startSceneProblem(scenes: SceneDocuments, path: string | undefined): string | undefined {
    if (path === undefined) return scenes.activeTab.kind === "prefab" ? PREFAB_START_SCENE_REASON : UNSAVED_START_SCENE_REASON;
    const kind = projectFileKind(path);
    if (kind !== "scene") return kind === "prefab" ? PREFAB_START_SCENE_REASON : NOT_A_SCENE_REASON;
    return scenes.startScene === normalizeProjectPath(path) ? ALREADY_START_SCENE_REASON : undefined;
}

export function setStartSceneCommand(scope: WorkspaceCommandScope): Command<string | undefined> {
    return scope.registry.addTargeted<string | undefined>({
        id: "file.setStartScene", category: FILE_CATEGORY, label: "Set as Start Scene",
        target: () => {
            const workspace = scope.workspaceOrNone();
            return workspace === undefined ? undefined : startSceneTarget(workspace.scenes);
        },
        checked: path => {
            const start = scope.workspaceOrNone()?.scenes.startScene;
            return path !== undefined && start !== undefined && start === normalizeProjectPath(path);
        },
        disabledReason: path => scope.sessionProblem() ?? startSceneProblem(scope.workspace().scenes, path),
        run: path => {
            if (path !== undefined) void scope.workspace().scenes.setStartScene(path);
        },
    });
}
