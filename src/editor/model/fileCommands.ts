import type {Command} from "./commandRegistry";
import {FILE_CATEGORY, setStartSceneCommand} from "./startSceneCommand";
import {editingProblem} from "./workspaceCommandScope";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";
import {OPEN_FOLDER_TEXT} from "./projectLibraryTexts";

export interface FileCommands {
    readonly newScene: Command<void>;
    readonly openScene: Command<void>;
    readonly openRecent: Command<string>;
    readonly clearRecent: Command<void>;
    readonly save: Command<void>;
    readonly saveAs: Command<void>;
    readonly saveAll: Command<void>;
    readonly setStartScene: Command<string | undefined>;
    readonly projectSettings: Command<void>;
    readonly build: Command<void>;
    readonly exportZip: Command<void>;
    readonly runProjectCode: Command<void>;
    readonly closeProject: Command<void>;

    offersProjectCode(): boolean;

    readonly openFolder: Command<void>;

    offersFolders(): boolean;
}

export interface OtherDocuments {
    focused(): boolean;

    dirty(): boolean;

    save(): Promise<void>;

    saveAll?(): Promise<void>;
}

export interface FileCommandHooks {
    readonly otherDocuments: OtherDocuments;

    openSceneChooser(): void;

    saveAs(): void;

    openProjectSettings(): void;

    openBuildWindow(): void;

    closeProject(): void;

    exportZip(): void;

    exportZipProblem(): string | undefined;

    runProjectCode(): void;

    offersProjectCode(): boolean;

    openFolder?(): void;

    offersFolders?(): boolean;

    buildUnavailableReason(): string | undefined;

    closeProjectProblem?(): string | undefined;
}

export const NO_RECENT_SCENES_REASON = "No recent scenes";

const SAVE_WHILE_PLAYING_REASON = "The scene can only be saved while editing; stop the game first";
const CODE_RUNS_REASON = "The project's code runs already";
const NO_FOLDERS_REASON = "This browser cannot open a folder of your computer here";
const OPEN_RECENT_LABEL = "Open Recent";

export function registerFileCommands(scope: WorkspaceCommandScope, hooks: FileCommandHooks): FileCommands {
    const registry = scope.registry;
    const playing = (): boolean => scope.playing();
    const editing = scope.whenOpen(editingProblem);
    const others = hooks.otherDocuments;
    const recordingProblem = scope.writing(workspace => workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON);
    return {
        newScene: scope.action("file.newScene", FILE_CATEGORY, "New Scene", workspace => void workspace.scenes.newScene(), {shortcuts: ["Ctrl+N"], disabledReason: scope.writing(editingProblem), explainsWhenDisabled: playing}),
        openScene: registry.add({id: "file.openScene", category: FILE_CATEGORY, label: "Open Scene…", shortcuts: ["Ctrl+O"], disabledReason: editing, explainsWhenDisabled: playing, run: () => hooks.openSceneChooser()}),
        openRecent: registry.addTargeted<string>({
            id: "file.openRecent", category: FILE_CATEGORY, label: OPEN_RECENT_LABEL,
            labelFor: path => `${OPEN_RECENT_LABEL}: ${path}`,
            choices: () => scope.workspaceOrNone()?.scenes.recentScenes() ?? [],
            disabledReason: () => editing(),
            run: path => void scope.workspace().scenes.openRecent(path),
        }),
        clearRecent: scope.action("file.clearRecentScenes", FILE_CATEGORY, "Clear Recent Scenes", workspace => workspace.scenes.clearRecentScenes(), {disabledReason: scope.whenOpen(workspace => workspace.scenes.recentScenes().length === 0 ? NO_RECENT_SCENES_REASON : undefined)}),
        save: scope.action("file.save", FILE_CATEGORY, "Save", workspace => void (others.focused() ? others.save() : workspace.scenes.save()), {
            shortcuts: ["Ctrl+S"],
            inTextEntry: "allowed",
            disabledReason: scope.writing(workspace => others.focused() || workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON),
            explainsWhenDisabled: playing,
        }),
        saveAs: registry.add({id: "file.saveAs", category: FILE_CATEGORY, label: "Save As…", shortcuts: ["Ctrl+Shift+S"], disabledReason: recordingProblem, explainsWhenDisabled: playing, run: () => hooks.saveAs()}),
        saveAll: scope.action("file.saveAll", FILE_CATEGORY, "Save All", workspace => void (async () => {
            if (others.dirty()) await (others.saveAll === undefined ? others.save() : others.saveAll());
            await workspace.scenes.saveAll();
        })(), {disabledReason: recordingProblem, explainsWhenDisabled: playing}),
        setStartScene: setStartSceneCommand(scope),
        projectSettings: registry.add({id: "file.projectSettings", category: FILE_CATEGORY, label: "Project Settings…", disabledReason: () => scope.writingProblem(), run: () => hooks.openProjectSettings()}),
        build: registry.add({
            id: "file.build", category: FILE_CATEGORY, label: "Build…", shortcuts: ["Ctrl+Shift+B"],
            disabledReason: scope.writing(() => hooks.buildUnavailableReason()),
            run: () => hooks.openBuildWindow(),
        }),
        exportZip: registry.add({id: "file.exportZip", category: FILE_CATEGORY, label: "Export Project as Zip…", disabledReason: () => hooks.exportZipProblem(), run: () => hooks.exportZip()}),
        runProjectCode: registry.add({id: "file.runProjectCode", category: FILE_CATEGORY, label: "Run This Project's Code…", disabledReason: () => hooks.offersProjectCode() ? undefined : CODE_RUNS_REASON, run: () => hooks.runProjectCode()}),
        offersProjectCode: () => hooks.offersProjectCode(),
        openFolder: registry.add({id: "file.openFolder", category: FILE_CATEGORY, label: OPEN_FOLDER_TEXT, disabledReason: () => hooks.offersFolders?.() === true ? undefined : NO_FOLDERS_REASON, run: () => hooks.openFolder?.()}),
        offersFolders: () => hooks.offersFolders?.() === true,
        closeProject: registry.add({id: "file.closeProject", category: FILE_CATEGORY, label: "Close Project", disabledReason: () => hooks.closeProjectProblem?.(), run: () => hooks.closeProject()}),
    };
}
