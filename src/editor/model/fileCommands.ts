import {hookedCommand} from "./commandHooks";
import type {CommandHook} from "./commandHooks";
import type {Command} from "./commandRegistry";
import {FILE_CATEGORY, setStartSceneCommand} from "./startSceneCommand";
import {editingProblem} from "./workspaceCommandScope";
import type {WorkspaceCommandScope} from "./workspaceCommandScope";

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
    readonly closeProject: Command<void>;
}

export interface OtherDocuments {
    focused(): boolean;

    dirty(): boolean;

    save(): Promise<void>;

    saveAll?(): Promise<void>;
}

export interface FileCommandHooks {
    readonly openSceneChooser: CommandHook;
    readonly saveAs: CommandHook;
    readonly projectSettings: CommandHook;
    readonly build: CommandHook;
    readonly closeProject: CommandHook | undefined;
    readonly otherDocuments: OtherDocuments;

    buildUnavailableReason(): string | undefined;

    closeProjectProblem?(): string | undefined;
}

export const CLOSE_PROJECT_UNAVAILABLE_REASON = "This editor page cannot return to the start screen";
export const NO_RECENT_SCENES_REASON = "No recent scenes";
export const NO_OTHER_DOCUMENTS: OtherDocuments = {focused: () => false, dirty: () => false, save: () => Promise.resolve()};

const SAVE_WHILE_PLAYING_REASON = "The scene can only be saved while editing; stop the game first";
const OPEN_RECENT_LABEL = "Open Recent";

function closeProjectCommand(scope: WorkspaceCommandScope, hooks: FileCommandHooks): Command<void> {
    const spec = {id: "file.closeProject", category: FILE_CATEGORY, label: "Close Project"};
    const hook = hooks.closeProject;
    if (hook === undefined) return scope.registry.add({...spec, disabledReason: () => CLOSE_PROJECT_UNAVAILABLE_REASON, run: () => undefined});
    return hookedCommand(scope.registry, {...spec, disabledReason: () => hooks.closeProjectProblem?.()}, hook);
}

export function registerFileCommands(scope: WorkspaceCommandScope, hooks: FileCommandHooks): FileCommands {
    const registry = scope.registry;
    const playing = (): boolean => scope.playing();
    const editing = scope.whenOpen(editingProblem);
    const others = hooks.otherDocuments;
    const recordingProblem = scope.writing(workspace => workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON);
    return {
        newScene: scope.action("file.newScene", FILE_CATEGORY, "New Scene", workspace => void workspace.scenes.newScene(), {shortcuts: ["Ctrl+N"], disabledReason: scope.writing(editingProblem), explainsWhenDisabled: playing}),
        openScene: hookedCommand(registry, {id: "file.openScene", category: FILE_CATEGORY, label: "Open Scene…", shortcuts: ["Ctrl+O"], disabledReason: editing, explainsWhenDisabled: playing}, hooks.openSceneChooser),
        openRecent: registry.addTargeted<string>({
            id: "file.openRecent", category: FILE_CATEGORY, label: OPEN_RECENT_LABEL,
            labelFor: path => `${OPEN_RECENT_LABEL}: ${path}`,
            choices: () => scope.workspaceOrNone()?.scenes.recentScenes() ?? [],
            disabledReason: () => editing(),
            run: path => void scope.workspace().scenes.openRecent(path),
        }),
        clearRecent: scope.action("file.clearRecentScenes", FILE_CATEGORY, "Clear Recent Scenes", workspace => {
            workspace.scenes.clearRecentScenes();
            registry.changed();
        }, {disabledReason: scope.whenOpen(workspace => workspace.scenes.recentScenes().length === 0 ? NO_RECENT_SCENES_REASON : undefined)}),
        save: scope.action("file.save", FILE_CATEGORY, "Save", workspace => {
            if (others.focused()) void others.save();
            else void workspace.scenes.save();
        }, {
            shortcuts: ["Ctrl+S"],
            inTextEntry: "allowed",
            disabledReason: scope.writing(workspace => others.focused() || workspace.recording ? undefined : SAVE_WHILE_PLAYING_REASON),
            explainsWhenDisabled: playing,
        }),
        saveAs: hookedCommand(registry, {id: "file.saveAs", category: FILE_CATEGORY, label: "Save As…", shortcuts: ["Ctrl+Shift+S"], disabledReason: recordingProblem, explainsWhenDisabled: playing}, hooks.saveAs),
        saveAll: scope.action("file.saveAll", FILE_CATEGORY, "Save All", workspace => void (async () => {
            if (others.dirty()) await (others.saveAll === undefined ? others.save() : others.saveAll());
            await workspace.scenes.saveAll();
        })(), {disabledReason: recordingProblem, explainsWhenDisabled: playing}),
        setStartScene: setStartSceneCommand(scope),
        projectSettings: hookedCommand(registry, {id: "file.projectSettings", category: FILE_CATEGORY, label: "Project Settings…", disabledReason: () => scope.writingProblem()}, hooks.projectSettings),
        build: hookedCommand(registry, {
            id: "file.build", category: FILE_CATEGORY, label: "Build…", shortcuts: ["Ctrl+Shift+B"],
            disabledReason: scope.writing(() => hooks.buildUnavailableReason()),
        }, hooks.build),
        closeProject: closeProjectCommand(scope, hooks),
    };
}
