import type {Entity} from "../../engine/core";
import {parentLookupOf, topmostKeys} from "../../engine/ui/tree/hierarchyDrop";
import {importAsepriteAnimation} from "./asepriteImport";
import {opensExternally, opensInEditor} from "./projectFiles";
import type {ProjectFileKind, ProjectItemKind} from "./projectFiles";
import type {ProjectPanelState} from "./projectPanelState";

export const BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT = "Blueprint graphs open in the engine-drawn editor: bun run editor (jsengine edit --app)";

export const EXTERNAL_EDITOR_UNAVAILABLE_TEXT = "Opening files in an external editor needs the desktop app or the dev server";

const UNDOABLE_REPLACE_TEXT = "Undo (Ctrl+Z) brings the old file back.";

function openBlueprintFile(panel: ProjectPanelState, path: string): void {
    if (panel.services.openBlueprint === undefined) panel.workspace.notice("info", BLUEPRINTS_OPEN_IN_APP_EDITOR_TEXT);
    else panel.services.openBlueprint(path);
}

export function openProjectFile(panel: ProjectPanelState, path: string, kind: ProjectFileKind): void {
    const workspace = panel.workspace;
    if (kind === "scene" || kind === "prefab") void workspace.scenes.open(path);
    else if (kind === "dataAsset") workspace.openDataAsset(path);
    else if (kind === "blueprint") openBlueprintFile(panel, path);
    else void openProjectFileExternally(panel, path);
}

export function activateProjectItem(panel: ProjectPanelState, path: string, kind: ProjectItemKind): void {
    if (kind === "folder") panel.openFolder(path);
    else if (opensInEditor(kind) || opensExternally(kind)) openProjectFile(panel, path, kind);
}

export async function openProjectFileExternally(panel: ProjectPanelState, path: string): Promise<void> {
    const workspace = panel.workspace;
    const files = workspace.session.files;
    if (files.openExternally === undefined) {
        workspace.notice("warn", EXTERNAL_EDITOR_UNAVAILABLE_TEXT);
        return;
    }
    try {
        await files.openExternally(path);
    } catch (error) {
        workspace.reportError(error);
    }
}

export async function showProjectPathInExplorer(panel: ProjectPanelState, path: string): Promise<void> {
    const files = panel.workspace.session.files;
    if (files.showInFolder === undefined) return;
    try {
        await files.showInFolder(path);
    } catch (error) {
        panel.workspace.reportError(error);
    }
}

export async function createPrefabsIn(panel: ProjectPanelState, entities: readonly Entity[], folder: string): Promise<void> {
    const workspace = panel.workspace;
    for (const entity of topmostKeys(entities, parentLookupOf(workspace.links()))) await workspace.createPrefab(entity, folder);
}

export async function importProjectAsepriteAnimation(panel: ProjectPanelState, path: string): Promise<void> {
    const workspace = panel.workspace;
    const written = await importAsepriteAnimation({
        files: workspace.files,
        readText: file => workspace.session.files.readText(file),
        run: work => workspace.run(work),
        confirmOverwrite: async animationPath => await panel.services.prompts.askForChoice({
            title: "Replace animation",
            message: `${animationPath} already exists. Replace it with the imported animation?${workspace.recording ? ` ${UNDOABLE_REPLACE_TEXT}` : ""}`,
            choices: [{label: "Replace", value: true, primary: true}],
        }) === true,
        record: command => workspace.record(command),
        notice: (level, text) => workspace.notice(level, text),
    }, path);
    if (written === undefined) return;
    await panel.reload();
    panel.reveal(written);
    panel.select({selected: [written], anchor: written});
}
