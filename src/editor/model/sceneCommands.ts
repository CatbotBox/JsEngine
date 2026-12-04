import type {Command, CommandSpec} from "./commandRegistry";
import {LAST_LOADED_SCENE_REASON, PREFAB_TAB_SCENES_REASON} from "./sceneDocuments";
import type {EditorSceneTab, SceneDocuments} from "./sceneDocuments";
import type {SceneEntry} from "./sceneTabs";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

export interface SceneCommands {
    readonly setActive: Command<SceneEntry>;
    readonly save: Command<SceneEntry>;
    readonly saveAs: Command<SceneEntry>;
    readonly load: Command<SceneEntry>;
    readonly unload: Command<SceneEntry>;
    readonly remove: Command<SceneEntry>;
    readonly closeTab: Command<EditorSceneTab>;
}

export const SCENE_CATEGORY = "Scene";
export const LAST_TAB_REASON = "The last tab stays open";

const NOT_LOADED_REASON = "The scene is not loaded; load it first";
const ALREADY_LOADED_REASON = "The scene is already loaded";
const NO_FILE_REASON = "The scene has no file to load from";
const ALREADY_ACTIVE_REASON = "Already the active scene";
const NEEDS_LOADED = true;
const LOADED_OR_NOT = false;
const KEEPS_ENTRY = false;
const REMOVES_ENTRY = true;

type SceneProblem = (documents: SceneDocuments, entry: SceneEntry) => string | undefined;
type SceneRun = (documents: SceneDocuments, entry: SceneEntry) => void;

export function isActiveEntry(scenes: SceneDocuments, entry: SceneEntry): boolean {
    return entry.loaded && entry.sceneId !== null && entry.sceneId === scenes.worldScenes.activeSceneId;
}

function sceneEntryProblem(scenes: SceneDocuments, entry: SceneEntry, needsLoaded: boolean): string | undefined {
    if (!scenes.activeTab.scenes.includes(entry)) return NOT_LOADED_REASON;
    return needsLoaded && !entry.loaded ? NOT_LOADED_REASON : undefined;
}

function unloadProblem(scenes: SceneDocuments, entry: SceneEntry): string | undefined {
    const tab = scenes.activeTab;
    if (tab.kind === "prefab") return PREFAB_TAB_SCENES_REASON;
    return entry.loaded && tab.loadedScenes().every(other => other === entry) ? LAST_LOADED_SCENE_REASON : undefined;
}

function loadProblem(documents: SceneDocuments, entry: SceneEntry): string | undefined {
    const problem = sceneEntryProblem(documents, entry, LOADED_OR_NOT);
    if (problem !== undefined) return problem;
    if (entry.loaded) return ALREADY_LOADED_REASON;
    return entry.path === null ? NO_FILE_REASON : undefined;
}

export function registerSceneCommands(scope: WorkspaceCommandScope): SceneCommands {
    const scenes = (): SceneDocuments => scope.workspace().scenes;
    const sceneCommand = (id: string, label: string, problem: SceneProblem, run: SceneRun, extra: Partial<CommandSpec<SceneEntry>> = {}): Command<SceneEntry> =>
        scope.registry.addTargeted<SceneEntry>({id, category: SCENE_CATEGORY, label, disabledReason: entry => scope.editingProblem() ?? problem(scenes(), entry), run: entry => run(scenes(), entry), ...extra});
    return {
        setActive: sceneCommand("scene.setActive", "Set Active Scene", (documents, entry) => {
            return sceneEntryProblem(documents, entry, NEEDS_LOADED) ?? (isActiveEntry(documents, entry) ? ALREADY_ACTIVE_REASON : undefined);
        }, (documents, entry) => void documents.setActiveScene(entry), {
            checked: entry => {
                const workspace = scope.workspaceOrNone();
                return workspace !== undefined && isActiveEntry(workspace.scenes, entry);
            },
        }),
        save: sceneCommand("scene.save", "Save Scene", (documents, entry) => scope.writingProblem() ?? sceneEntryProblem(documents, entry, NEEDS_LOADED), (documents, entry) => void documents.saveEntry(entry)),
        saveAs: sceneCommand("scene.saveAs", "Save Scene As…", (documents, entry) => scope.writingProblem() ?? sceneEntryProblem(documents, entry, NEEDS_LOADED), (documents, entry) => void documents.saveEntryAs(entry)),
        load: sceneCommand("scene.load", "Load Scene", loadProblem, (documents, entry) => void documents.loadScene(entry)),
        unload: sceneCommand("scene.unload", "Unload Scene", (documents, entry) => sceneEntryProblem(documents, entry, NEEDS_LOADED) ?? unloadProblem(documents, entry),
            (documents, entry) => void documents.unloadScene(entry, KEEPS_ENTRY)),
        remove: sceneCommand("scene.remove", "Remove Scene", (documents, entry) => sceneEntryProblem(documents, entry, LOADED_OR_NOT) ?? unloadProblem(documents, entry),
            (documents, entry) => void documents.unloadScene(entry, REMOVES_ENTRY)),
        closeTab: scope.registry.addTargeted<EditorSceneTab>({
            id: "scene.closeTab", category: SCENE_CATEGORY, label: "Close Tab",
            disabledReason: tab => scope.sessionProblem() ?? (scenes().tabs.tabs.length <= 1 || !scenes().tabs.tabs.includes(tab) ? LAST_TAB_REASON : undefined),
            run: tab => void scenes().closeTab(tab),
        }),
    };
}
