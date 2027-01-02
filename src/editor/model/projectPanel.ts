import type {Entity} from "../../engine/core";
import type {DragPayload} from "./editorWorkspace";
import type {ProjectOperations} from "./assetCommands";
import {createProjectBlueprint} from "./blueprintCreation";
import {createProjectDataAsset, createProjectFolder, createProjectPrefab, createProjectScene, createProjectScript} from "./projectCreations";
import {acceptsFolderDrop} from "./projectDrops";
import {duplicateProjectPaths, moveProjectPathsInto, removeProjectPaths, renameProjectPath} from "./projectFileEdits";
import type {ProjectFileKind, ProjectItemKind} from "./projectFiles";
import {activateProjectItem, createPrefabsIn, importProjectAsepriteAnimation, openProjectFile, openProjectFileExternally, showProjectPathInExplorer} from "./projectOpening";
import {ProjectPanelState} from "./projectPanelState";

export class ProjectPanel extends ProjectPanelState implements ProjectOperations {
    public createFolder(parent: string): Promise<void> {
        return createProjectFolder(this, parent);
    }

    public createScene(folder: string): Promise<void> {
        return createProjectScene(this, folder);
    }

    public createBlueprint(folder: string): Promise<void> {
        return createProjectBlueprint(this, folder);
    }

    public createPrefab(folder: string): Promise<void> {
        return createProjectPrefab(this, folder);
    }

    public createScript(folder: string): Promise<void> {
        return createProjectScript(this, folder);
    }

    public createDataAsset(folder: string, typeName: string): Promise<void> {
        return createProjectDataAsset(this, folder, typeName);
    }

    public rename(path: string): Promise<void> {
        return renameProjectPath(this, path);
    }

    public moveInto(paths: readonly string[], folder: string): Promise<void> {
        return moveProjectPathsInto(this, paths, folder);
    }

    public duplicate(paths: readonly string[]): Promise<void> {
        return duplicateProjectPaths(this, paths);
    }

    public remove(paths: readonly string[]): Promise<void> {
        return removeProjectPaths(this, paths);
    }

    public open(path: string, kind: ProjectFileKind): void {
        openProjectFile(this, path, kind);
    }

    public openExternally(path: string): Promise<void> {
        return openProjectFileExternally(this, path);
    }

    public openInCodePanel(path: string): void {
        this.services.openCode(path);
    }

    public activate(path: string, kind: ProjectItemKind): void {
        activateProjectItem(this, path, kind);
    }

    public showInExplorer(path: string): Promise<void> {
        return showProjectPathInExplorer(this, path);
    }

    public importAsepriteAnimation(path: string): Promise<void> {
        return importProjectAsepriteAnimation(this, path);
    }

    public createPrefabs(entities: readonly Entity[], folder: string): Promise<void> {
        return createPrefabsIn(this, entities, folder);
    }

    public async dropOnFolder(drag: DragPayload, folder: string): Promise<void> {
        if (!acceptsFolderDrop(drag, folder)) return;
        if (drag.kind === "entities") await this.createPrefabs(drag.entities, folder);
        else await this.moveInto(drag.movedPaths, folder);
    }
}
