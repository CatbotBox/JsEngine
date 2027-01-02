import {errorText} from "../../engine/debugging/errorText";
import type {ProjectFileVersion} from "../project/projectFileVersions";
import type {BlueprintEditors} from "./blueprints/blueprintEditors";
import type {CodeDocuments} from "./code/codeDocuments";
import type {DataAssetsPanel} from "./dataAssetsPanel";
import type {EditorWorkspace} from "./editorWorkspace";
import type {InputMapDraft} from "./inputMapDraft";
import type {NetworkPlayDraft} from "./networkPlayDraft";
import {allProjectPaths} from "./projectFiles";
import type {ManifestDraft} from "./projectManifestEdits";
import type {ProjectSettingsModel} from "./projectSettingsModel";
import type {SceneContent} from "./sceneContent";
import {sceneEntryName} from "./sceneTabs";
import type {SceneTabKind} from "./sceneTabs";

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

export interface KeptSettingsFile<D> {
    readonly path: string;
    readonly baseVersion: ProjectFileVersion;
    readonly draft: D;
}

export interface KeptProjectSettings {
    readonly manifest?: KeptSettingsFile<ManifestDraft>;
    readonly inputMap?: KeptSettingsFile<InputMapDraft>;
    readonly network?: NetworkPlayDraft;
}

export interface KeptChanges {
    readonly sceneTabs: readonly KeptSceneTab[];
    readonly blueprints: readonly KeptText[];
    readonly dataAssets: readonly KeptText[];
    readonly code: readonly KeptText[];
    readonly settings?: KeptProjectSettings;
}

export interface ChangedDocuments {
    readonly workspace: EditorWorkspace;
    readonly blueprints: BlueprintEditors | undefined;
    readonly dataAssets: DataAssetsPanel | undefined;
    readonly code: CodeDocuments | undefined;
    readonly settings: Pick<ProjectSettingsModel, "changesToKeep"> | undefined;
}

export interface RestoringDocuments extends Omit<ChangedDocuments, "settings"> {
    openSettings(kept: KeptProjectSettings): void;
}

interface TextRestorer {
    restoreChanges(kept: KeptText): Promise<void>;
}

export const NOTHING_KEPT: KeptChanges = {sceneTabs: [], blueprints: [], dataAssets: [], code: []};

const PROJECT_SETTINGS_NAME = "the project settings";
const NAME_SEPARATOR = ", ";
const NO_SETTINGS: KeptProjectSettings = {};

export function changesToKeep({workspace, blueprints, dataAssets, code, settings}: ChangedDocuments): KeptChanges | undefined {
    const sceneTabs = workspace.scenes.changesToKeep();
    if (sceneTabs === undefined) return undefined;
    return {sceneTabs, blueprints: blueprints?.changesToKeep() ?? [], dataAssets: dataAssets?.changesToKeep() ?? [], code: code?.changesToKeep() ?? [], settings: settings?.changesToKeep()};
}

export function holdsChanges({sceneTabs, blueprints, dataAssets, code, settings}: KeptChanges): boolean {
    return sceneTabs.length > 0 || blueprints.length > 0 || dataAssets.length > 0 || code.length > 0 || settings !== undefined;
}

function partsOf({sceneTabs, blueprints, dataAssets, code, settings: {manifest, inputMap, network} = NO_SETTINGS}: KeptChanges): unknown[] {
    return [
        ...sceneTabs.flatMap(({kind, shown, scenes}) => [kind, shown, ...scenes.flatMap(({path, loaded, active, changes}) => [path, loaded, active, changes])]),
        ...[...blueprints, ...dataAssets, ...code].flatMap(({path, text, baseVersion}) => [path, text, baseVersion]),
        manifest?.draft, inputMap?.draft, network,
    ];
}

export function sameChanges(first: KeptChanges, second: KeptChanges): boolean {
    const parts = partsOf(first), others = partsOf(second);
    return parts.length === others.length && parts.every((part, index) => part === others[index]);
}

export function namesOfKeptTab(tab: KeptSceneTab): string[] {
    return tab.scenes.flatMap(scene => scene.changes === undefined ? [] : [scene.path ?? sceneEntryName(scene)]);
}

export function namesOfChanges({sceneTabs, blueprints, dataAssets, code, settings}: KeptChanges): string[] {
    return [...sceneTabs.flatMap(namesOfKeptTab), ...[...blueprints, ...dataAssets, ...code].map(({path}) => path), ...settings === undefined ? [] : [PROJECT_SETTINGS_NAME]];
}

export function namesText(names: readonly string[]): string {
    return names.join(NAME_SEPARATOR);
}

export async function restoreKeptChanges(documents: RestoringDocuments, kept: KeptChanges): Promise<KeptChanges> {
    const {workspace} = documents, restored: string[] = [];
    const sceneTabs = await workspace.scenes.restoreChanges(kept.sceneTabs);
    for (const tab of kept.sceneTabs) if (!sceneTabs.includes(tab)) restored.push(...namesOfKeptTab(tab));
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
    const failed: KeptChanges = {sceneTabs, blueprints: await restoreTexts(kept.blueprints, documents.blueprints), dataAssets: await restoreTexts(kept.dataAssets, documents.dataAssets), code: await restoreTexts(kept.code, documents.code)};
    if (kept.settings !== undefined) {
        documents.openSettings(kept.settings);
        restored.push(PROJECT_SETTINGS_NAME);
    }
    if (restored.length > 0) workspace.notice("info", `Your unsaved changes are back: ${namesText(restored)}`);
    return failed;
}
