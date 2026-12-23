import {errorText} from "../../engine/debugging/errorText";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {BlueprintEditors} from "./blueprints/blueprintEditors";
import type {DataAssetsPanel} from "./dataAssetsPanel";
import type {EditorStorage} from "./editorStorage";
import type {EditorWorkspace} from "./editorWorkspace";
import type {InputMapDraft} from "./inputMapDraft";
import type {NetworkPlayDraft} from "./networkPlayDraft";
import {allProjectPaths} from "./projectFiles";
import type {ManifestDraft} from "./projectManifestEdits";
import type {ProjectSettingsModel} from "./projectSettingsModel";
import type {SceneContent} from "./sceneContent";
import {sceneEntryName} from "./sceneTabs";
import type {SceneTabKind} from "./sceneTabs";

export const KEPT_CHANGES_STORAGE_KEY = "jsengine.editor.keptChanges";

export interface KeptText {
    readonly path: string;
    readonly text: string;
    readonly baseVersion?: ProjectFileVersion;
}

export interface KeptSceneChanges {
    readonly sceneText: string;
    readonly savedContent?: SceneContent;
    readonly baseVersion?: ProjectFileVersion;
}

export interface KeptScene {
    readonly path: string | null;
    readonly loaded: boolean;
    readonly active: boolean;
    readonly changes?: KeptSceneChanges;
}

export interface KeptSceneTab {
    readonly kind: SceneTabKind;
    readonly shown: boolean;
    readonly scenes: readonly KeptScene[];
}

export interface KeptProjectSettings {
    readonly manifest?: ManifestDraft;
    readonly inputMap?: {readonly path: string, readonly draft: InputMapDraft};
    readonly network?: NetworkPlayDraft;
}

export interface KeptChanges {
    readonly sceneTabs: readonly KeptSceneTab[];
    readonly blueprints: readonly KeptText[];
    readonly dataAssets: readonly KeptText[];
    readonly settings?: KeptProjectSettings;
}

export interface ChangedDocuments {
    readonly workspace: EditorWorkspace;
    readonly blueprints: BlueprintEditors | undefined;
    readonly dataAssets: DataAssetsPanel | undefined;
    readonly settings: ProjectSettingsModel | undefined;
}

export interface RestoringDocuments extends Omit<ChangedDocuments, "settings"> {
    openSettings(kept: KeptProjectSettings): void;
}

interface TextRestorer {
    restoreChanges(kept: KeptText): Promise<void>;
}

type KeptChangesByProject = Readonly<Record<string, KeptChanges>>;

const NOTHING_KEPT: KeptChangesByProject = {};
const PROJECT_SETTINGS_NAME = "the project settings";
const NAME_SEPARATOR = ", ";

function keptByProject(storage: EditorStorage): KeptChangesByProject {
    const text = storage.read(KEPT_CHANGES_STORAGE_KEY);
    return text === null ? NOTHING_KEPT : JSON.parse(text) as KeptChangesByProject;
}

function store(storage: EditorStorage, projectKey: string, keptOrNone: KeptChanges | undefined): void {
    const others = Object.entries(keptByProject(storage)).filter(([key]) => key !== projectKey);
    storage.write(KEPT_CHANGES_STORAGE_KEY, JSON.stringify(Object.fromEntries(keptOrNone === undefined ? others : [...others, [projectKey, keptOrNone]])));
}

function holdsChanges({sceneTabs, blueprints, dataAssets, settings}: KeptChanges): boolean {
    return sceneTabs.length > 0 || blueprints.length > 0 || dataAssets.length > 0 || settings !== undefined;
}

function namesOf(tab: KeptSceneTab): string[] {
    return tab.scenes.flatMap(scene => scene.changes === undefined ? [] : [scene.path ?? sceneEntryName(scene)]);
}

export async function keepChanges({workspace, blueprints, dataAssets, settings}: ChangedDocuments, storage: EditorStorage): Promise<void> {
    if (workspace.readOnly) return;
    const kept: KeptChanges = {
        sceneTabs: await workspace.scenes.changesToKeep(),
        blueprints: blueprints?.changesToKeep() ?? [],
        dataAssets: dataAssets?.changesToKeep() ?? [],
        settings: settings?.changesToKeep(),
    };
    store(storage, workspace.scenes.projectKey(), holdsChanges(kept) ? kept : undefined);
}

export async function restoreKeptChanges(documents: RestoringDocuments, storage: EditorStorage): Promise<void> {
    const {workspace} = documents, projectKey = workspace.scenes.projectKey();
    const kept = keptByProject(storage)[projectKey];
    if (kept === undefined || workspace.readOnly) return;
    const restored: string[] = [], sceneTabs: KeptSceneTab[] = [];
    for (const tab of await workspace.scenes.restoreChanges(kept.sceneTabs)) sceneTabs.push(tab);
    for (const tab of kept.sceneTabs) if (!sceneTabs.includes(tab)) restored.push(...namesOf(tab));
    const files = allProjectPaths(await workspace.session.files.list());
    const restoreTexts = async (texts: readonly KeptText[], restorer: TextRestorer | undefined): Promise<KeptText[]> => {
        const failed: KeptText[] = [];
        for (const text of texts) {
            if (!files.has(text.path)) {
                workspace.notice("warn", `The unsaved changes in ${text.path} were dropped, because that file is gone`);
                continue;
            }
            try {
                if (restorer === undefined) throw new Error("its editor is not open");
                await restorer.restoreChanges(text);
                restored.push(text.path);
            } catch (error) {
                failed.push(text);
                workspace.notice("error", `The unsaved changes in ${text.path} could not be brought back: ${errorText(error)}`);
            }
        }
        return failed;
    };
    const failed: KeptChanges = {sceneTabs, blueprints: await restoreTexts(kept.blueprints, documents.blueprints), dataAssets: await restoreTexts(kept.dataAssets, documents.dataAssets)};
    if (kept.settings !== undefined) {
        documents.openSettings(kept.settings);
        restored.push(PROJECT_SETTINGS_NAME);
    }
    store(storage, projectKey, holdsChanges(failed) ? failed : undefined);
    if (restored.length > 0) workspace.notice("info", `Your unsaved changes are back: ${restored.join(NAME_SEPARATOR)}`);
}
