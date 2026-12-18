import {DATA_ASSET_FILE_SUFFIX} from "../../engine/scene/dataAssetDocument";
import {SCENE_DOCUMENT_FORMAT, SCENE_DOCUMENT_VERSION, sceneDocumentText} from "../../engine/scene/sceneDocument";
import {FileExistenceCommand, newFileSnapshot, newFolderSnapshot} from "./fileUndo";
import {fileNameProblem, joinProjectPath, PREFAB_EXTENSION, SCENE_EXTENSION, uniqueChildPath} from "./projectFiles";
import type {ProjectPanelState} from "./projectPanelState";
import {DEFAULT_PREFAB_NAME, DEFAULT_SCRIPT_NAME, prefabTemplateText, SCRIPT_EXTENSION, scriptTemplate} from "./projectTemplates";

export const NEW_FOLDER_NAME = "New Folder";
export const NEW_SCENE_NAME = "New Scene";

export const CREATE_TEXT = "Create";
const PRESENT_AFTER = true;
const EXPANDED = true;
const REBUILD_HINT = "the editor rebuilds the game code and runs jsengine generate when the project server sees the new file";
const NO_REBUILD_HINT = "this editor has no project server, so run jsengine generate and rebuild the project to use it";

export async function createProjectFile(panel: ProjectPanelState, label: string, path: string, contents: string): Promise<boolean> {
    const workspace = panel.workspace;
    const created = await workspace.run(async () => {
        await workspace.files.write(path, contents);
        workspace.record(new FileExistenceCommand(label, [newFileSnapshot(path, contents)], PRESENT_AFTER));
        return true;
    });
    if (created !== true) return false;
    await panel.reload();
    panel.reveal(path);
    return true;
}

export async function createProjectFolder(panel: ProjectPanelState, parent: string): Promise<void> {
    const workspace = panel.workspace;
    const name = await panel.services.prompts.askForText({title: "New folder", label: "Folder name", initialValue: NEW_FOLDER_NAME, confirmText: CREATE_TEXT, validate: value => panel.nameProblem(parent, value)});
    if (name === undefined) return;
    const path = joinProjectPath(parent, name.trim());
    const created = await workspace.run(async () => {
        await workspace.files.makeDirectory(path);
        workspace.record(new FileExistenceCommand("Create Folder", [newFolderSnapshot(path)], PRESENT_AFTER));
        return true;
    });
    if (created !== true) return;
    panel.setExpanded(parent, EXPANDED);
    await panel.reload();
}

export async function createProjectScene(panel: ProjectPanelState, folder: string): Promise<void> {
    const name = await panel.services.prompts.askForText({
        title: "New scene", label: "Scene name", initialValue: NEW_SCENE_NAME, confirmText: CREATE_TEXT,
        validate: value => panel.nameProblem(folder, `${value.trim()}${SCENE_EXTENSION}`),
    });
    if (name === undefined) return;
    const path = uniqueChildPath(panel.existingPaths(), folder, name.trim(), SCENE_EXTENSION);
    await createProjectFile(panel, "Create Scene", path, sceneDocumentText({format: SCENE_DOCUMENT_FORMAT, version: SCENE_DOCUMENT_VERSION, entities: []}));
}

export async function createProjectPrefab(panel: ProjectPanelState, folder: string): Promise<void> {
    const name = await panel.services.prompts.askForText({
        title: "New prefab", label: "Prefab name", initialValue: DEFAULT_PREFAB_NAME, confirmText: CREATE_TEXT,
        validate: value => panel.nameProblem(folder, `${value.trim()}${PREFAB_EXTENSION}`),
    });
    if (name === undefined) return;
    const path = uniqueChildPath(panel.existingPaths(), folder, name.trim(), PREFAB_EXTENSION);
    await createProjectFile(panel, "Create Prefab", path, prefabTemplateText(name.trim()));
}

export async function createProjectScript(panel: ProjectPanelState, folder: string): Promise<void> {
    const name = await panel.services.prompts.askForText({
        title: "New script", label: "Component name (the system is named after it)", initialValue: DEFAULT_SCRIPT_NAME, confirmText: CREATE_TEXT,
        validate: value => fileNameProblem(value),
    });
    if (name === undefined) return;
    const template = scriptTemplate(name);
    const path = uniqueChildPath(panel.existingPaths(), folder, template.fileStem, SCRIPT_EXTENSION);
    if (!await createProjectFile(panel, "Create Script", path, template.text)) return;
    const hint = panel.services.rebuildsOnCodeChange ? REBUILD_HINT : NO_REBUILD_HINT;
    panel.workspace.notice("info", `Created ${path} with ${template.componentName} and ${template.systemName}; ${hint}`);
}

export async function createProjectDataAsset(panel: ProjectPanelState, folder: string, typeName: string): Promise<void> {
    const name = await panel.services.prompts.askForText({
        title: `New ${typeName} data asset`, label: "Data asset name", initialValue: typeName, confirmText: CREATE_TEXT,
        validate: value => panel.nameProblem(folder, `${value.trim()}${DATA_ASSET_FILE_SUFFIX}`),
    });
    if (name === undefined) return;
    const path = uniqueChildPath(panel.existingPaths(), folder, name.trim(), DATA_ASSET_FILE_SUFFIX);
    if (await panel.workspace.createDataAsset(typeName, path)) await panel.reload();
}
