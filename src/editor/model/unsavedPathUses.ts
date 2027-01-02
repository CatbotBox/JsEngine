import {namesAny} from "../project/projectFileUses";
import {changesToKeep} from "./keptChanges";
import type {ChangedDocuments, KeptChanges} from "./keptChanges";
import {sceneEntryName} from "./sceneTabs";

export interface OpenDocuments {
    readonly changed: () => ChangedDocuments;
    readonly saveAll: () => Promise<void>;
}

export interface UnsavedUser {
    readonly pathOrNone: string | undefined;
    readonly name: string;
}

interface UnsavedText extends UnsavedUser {
    readonly text: string;
}

const PROJECT_SETTINGS_NAME = "the project settings";

function unsavedTextsOf({sceneTabs, blueprints, dataAssets, code, settings}: KeptChanges): UnsavedText[] {
    const scenes = sceneTabs.flatMap(tab => tab.scenes).flatMap(({path, changes}) => changes === undefined ? [] : [{pathOrNone: path ?? undefined, name: path ?? sceneEntryName({path}), text: changes.sceneText}]);
    const texts = [...blueprints, ...dataAssets, ...code].map(({path, text}) => ({pathOrNone: path, name: path, text}));
    const settingsFiles = [settings?.manifest, settings?.inputMap].flatMap(file => file === undefined ? [] : [{pathOrNone: file.path, name: PROJECT_SETTINGS_NAME, text: JSON.stringify(file.draft)}]);
    return [...scenes, ...texts, ...settingsFiles];
}

export async function unsavedUsersOf(documents: OpenDocuments, files: ReadonlySet<string>, usingPaths: ReadonlySet<string>): Promise<readonly UnsavedUser[]> {
    const changed = documents.changed(), {scenes} = changed.workspace;
    await scenes.markShownEdits();
    await scenes.readEdits();
    const kept = changesToKeep(changed);
    if (kept === undefined) throw new Error("the unsaved changes could not be read; save them first");
    return unsavedTextsOf(kept).filter(({pathOrNone, text}) => (pathOrNone !== undefined && usingPaths.has(pathOrNone)) || namesAny(text, files));
}

export function documentsLosingSteps(documents: OpenDocuments, usingPaths: readonly string[]): readonly string[] {
    const {workspace, blueprints} = documents.changed();
    const uses = (path: string | null): boolean => path !== null && usingPaths.includes(path);
    const tabs = workspace.scenes.tabs.tabs.filter(tab => tab.history.undo.hasSceneSteps && tab.loadedScenes().some(entry => uses(entry.path)));
    const graphs = (blueprints?.paths ?? []).filter(path => uses(path) && blueprints?.editorOf(path)?.undo.canUndo === true);
    return [...tabs.map(tab => tab.name), ...graphs];
}
