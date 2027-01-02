import type {Entity} from "../../engine/core";
import {errorText} from "../../engine/debugging/errorText";
import {parentLookupOf, topmostKeys} from "../../engine/ui/tree/hierarchyDrop";
import {importAsepriteAnimation} from "./asepriteImport";
import {isTextKind, opensAsTextOutside, opensInEditor, projectFileKind} from "./projectFiles";
import type {ProjectFileKind, ProjectItemKind} from "./projectFiles";
import type {ProjectPanelState} from "./projectPanelState";

export const EXTERNAL_EDITOR_UNAVAILABLE_TEXT = "Opening files in an external editor needs the desktop app or the dev server";

export const EXTERNAL_EDITOR_FAILED_TITLE = "The external editor did not open";
export const OPEN_IN_CODE_PANEL_LABEL = "Open in Code Panel";

const UNDOABLE_REPLACE_TEXT = "Undo (Ctrl+Z) brings the old file back.";

export function openProjectFile(panel: ProjectPanelState, path: string, kind: ProjectFileKind): void {
    const workspace = panel.workspace;
    if (kind === "scene" || kind === "prefab") void workspace.scenes.open(path);
    else if (kind === "dataAsset") workspace.openDataAsset(path);
    else if (kind === "blueprint") panel.services.openBlueprint(path);
    else if (isTextKind(kind) && (workspace.session.files.openExternally === undefined || !opensAsTextOutside(path))) panel.services.openCode(path);
    else void openProjectFileExternally(panel, path);
}

export function activateProjectItem(panel: ProjectPanelState, path: string, kind: ProjectItemKind): void {
    if (kind === "folder") panel.openFolder(path);
    else if (opensInEditor(kind)) openProjectFile(panel, path, kind);
}

async function offerCodePanel({services}: ProjectPanelState, path: string, problem: string): Promise<void> {
    const accepted = await services.prompts.askForChoice({title: EXTERNAL_EDITOR_FAILED_TITLE, message: problem, choices: [{label: OPEN_IN_CODE_PANEL_LABEL, value: true, primary: true}]});
    if (accepted === true) services.openCode(path);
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
        if (isTextKind(projectFileKind(path))) await offerCodePanel(panel, path, errorText(error));
        else workspace.reportError(error);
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
