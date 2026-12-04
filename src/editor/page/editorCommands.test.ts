import {describe, expect, test} from "../../engine/testing/harness";
import {keyChordOf} from "../model/commandRegistry";
import type {KeyEventLike, RegisteredCommand} from "../model/commandRegistry";
import {CLOSE_PROJECT_UNAVAILABLE_REASON, NO_RECENT_SCENES_REASON} from "../model/fileCommands";
import {NO_TWEEN_SELECTED_REASON, PREVIEW_TWEENS_LABEL, PREVIEW_WHILE_PLAYING_REASON, STOP_TWEEN_PREVIEW_LABEL} from "../model/playCommands";
import {PANEL_CLOSED_REASON, PANEL_DOCKED_REASON, PANEL_HAS_OWN_WINDOW_REASON} from "../model/windowCommands";
import {ALREADY_START_SCENE_REASON, PREFAB_START_SCENE_REASON, UNSAVED_START_SCENE_REASON} from "../model/startSceneCommand";
import {STOP_GAME_REASON, WAITING_REASON} from "../model/workspaceCommandScope";
import {READ_ONLY_GUEST_REASON} from "../model/guestAccess";
import {action, fakeEditor, find, FIRST, items, labels, LEVEL_SCENE, MAIN_SCENE, menuBarItems, menuNamed, openMain, SECOND} from "./editorCommandsTestHarness";
import type {FakeEditor} from "./editorCommandsTestHarness";
import {dockTabMenu} from "../model/editorMenus";
import {NOTHING_SELECTED_IN_PROJECT_REASON, SHOW_IN_EXPLORER_UNAVAILABLE_REASON} from "../model/assetCommands";
import {projectFolderMenu, projectItemMenu} from "../model/projectMenus";
import {PREFAB_TAB_SCENES_REASON} from "../model/sceneDocuments";
import type {DockPanelId} from "../project/dockPanelIds";
import {DOCK_PANEL_KINDS} from "../project/dockPanelIds";
import type {MenuItem, MenuSubmenu} from "./popupMenu";
import {HANDLE_ROTATION_MOVE_ONLY_REASON, HANDLE_ROTATION_UNROTATED_REASON} from "../model/handleModes";

const ENEMY_PREFAB = "prefabs/enemy.prefab.json";

function boundCommand(editor: FakeEditor, event: KeyEventLike): RegisteredCommand {
    const command = editor.registry.commandFor(keyChordOf(event));
    if (command === undefined) throw new Error(`nothing is bound to ${event.key}`);
    return command;
}

function key(text: string, modifiers: Partial<Omit<KeyEventLike, "key">> = {}): KeyEventLike {
    return {key: text, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...modifiers};
}

describe("editor menu bar", () => {
    test("menu items show their shortcuts", () => {
        const menus = menuBarItems(fakeEditor());
        expect(action(menuNamed(menus, "File"), "Save").shortcut).toBe("Ctrl+S");
        expect(action(menuNamed(menus, "File"), "Save As…").shortcut).toBe("Ctrl+Shift+S");
        expect(action(menuNamed(menus, "Edit"), "Redo").shortcut).toBe("Ctrl+Y");
        expect(action(menuNamed(menus, "Edit"), "Delete").shortcut).toBe("Del");
        expect(action(menuNamed(menus, "Help"), "Command Palette…").shortcut).toBe("Ctrl+Shift+P");
    });

    test("features that do not exist yet are disabled with the step that brings them", () => {
        const editor = fakeEditor();
        editor.mount();
        const menus = menuBarItems(editor);
        const reasonOf = (menu: string, ...path: string[]): string | undefined => action(menuNamed(menus, menu), ...path).title;
        expect(reasonOf("Assets", "Show in Explorer")).toBe(SHOW_IN_EXPLORER_UNAVAILABLE_REASON);
        expect(action(menuNamed(menus, "Assets"), "Create", "Prefab").disabled).toBe(false);
        expect(action(menuNamed(menus, "Assets"), "Create", "Script").disabled).toBe(false);
        expect(action(menuNamed(menus, "Entity"), "Create Empty").disabled).toBe(false);
    });

    test("no menu or palette command is a placeholder any more", () => {
        expect(fakeEditor().registry.all().filter(command => command.planned).map(command => command.id)).toEqual([]);
    });

    test("entity templates create through the workspace and are disabled when the game lacks their components", () => {
        const editor = fakeEditor();
        expect(action(menuNamed(menuBarItems(editor), "Entity"), "Camera").title).toBe(WAITING_REASON);
        editor.mount();
        const entityMenu = menuNamed(menuBarItems(editor), "Entity");
        for (const label of ["Camera", "Sprite", "Text", "Directional Light", "Point Light", "Ambient Light"]) action(entityMenu, label).run();
        expect(editor.calls).toEqual(["createFromTemplate camera", "createFromTemplate sprite", "createFromTemplate text", "createFromTemplate directionalLight", "createFromTemplate pointLight", "createFromTemplate ambientLight"]);
        const mesh = action(entityMenu, "Mesh");
        expect([mesh.disabled, mesh.title]).toEqual([true, "This game registers no RenderMesh component, so it cannot make a Mesh"]);
        expect(editor.registry.get("entity.createCamera")?.stateAlone().label).toBe("Create Camera");
    });

    test("every panel has a window command that shows it through the host; Reset Layout is the host's", () => {
        const editor = fakeEditor();
        const windowMenu = (): MenuItem[] => menuNamed(menuBarItems(editor), "Window");
        for (const label of ["Scene", "Game", "Hierarchy", "Inspector", "Data Assets"]) action(windowMenu(), label).run();
        action(windowMenu(), "Reset Layout").run();
        expect(editor.calls).toEqual(["showPanel scene", "showPanel game", "showPanel hierarchy", "showPanel inspector", "showPanel assets", "resetLayout"]);
        expect(DOCK_PANEL_KINDS.map(panel => editor.registry.get(`window.${panel}`)?.stateAlone().enabled)).toEqual(DOCK_PANEL_KINDS.map(() => true));
    });

    test("another Scene view is added from a tab's Add Tab menu by its instance id, or from Window > New Scene View", () => {
        const editor = fakeEditor();
        const addTab = (find(items(dockTabMenu(editor.commands, "game", ["scene:2"])), "Add Tab") as MenuSubmenu).items;
        expect(labels(addTab)).toEqual(["Scene"]);
        action(addTab, "Scene").run();
        action(menuNamed(menuBarItems(editor), "Window"), "New Scene View").run();
        expect(editor.calls).toEqual(["addPanelBeside scene:2 game", "openSceneView"]);
        const closeExtra = action(items(dockTabMenu(editor.commands, "scene:2", [])), "Close Tab");
        expect(closeExtra.disabled).toBe(false);
    });

    test("a dock tab floats into its own window and docks back, the Scene and Game views like any other", () => {
        const editor = fakeEditor();
        const tabMenu = (panel: DockPanelId): MenuItem[] => items(dockTabMenu(editor.commands, panel, []));
        const state = (panel: DockPanelId, label: string): [boolean | undefined, string | undefined] => [action(tabMenu(panel), label).disabled, action(tabMenu(panel), label).title];
        expect(state("console", "Dock Tab")).toEqual([true, PANEL_DOCKED_REASON]);
        action(tabMenu("console"), "Float Tab").run();
        expect(state("console", "Float Tab")).toEqual([true, PANEL_HAS_OWN_WINDOW_REASON]);
        expect(state("console", "Dock Tab")).toEqual([false, undefined]);
        action(tabMenu("console"), "Dock Tab").run();
        for (const view of ["scene", "game"] as const) {
            expect(state(view, "Float Tab")).toEqual([false, undefined]);
            action(tabMenu(view), "Float Tab").run();
            expect(state(view, "Float Tab")).toEqual([true, PANEL_HAS_OWN_WINDOW_REASON]);
            action(tabMenu(view), "Dock Tab").run();
        }
        editor.commands.window.closePanel.runWith("history");
        expect(state("history", "Float Tab")).toEqual([true, PANEL_CLOSED_REASON]);
        expect(state("history", "Dock Tab")).toEqual([true, PANEL_CLOSED_REASON]);
        expect(editor.calls).toEqual(["floatPanel console", "dockPanel console", "floatPanel scene", "dockPanel scene", "floatPanel game", "dockPanel game", "closePanel history"]);
    });

    test("Preferences… opens before the game connects", () => {
        const editor = fakeEditor();
        const preferences = action(menuNamed(menuBarItems(editor), "Edit"), "Preferences…");
        expect(preferences.disabled).toBe(false);
        preferences.run();
        expect(editor.calls).toEqual(["openPreferences"]);
    });

    test("Pivot/Center and Local/Global flip the workspace's handle modes", () => {
        const editor = fakeEditor();
        editor.mount();
        editor.workspace.selectionRotated = true;
        expect(editor.commands.tools.handlePosition.runAlone()).toBe(true);
        expect(editor.workspace.handleModes).toEqual({position: "pivot", rotation: "global"});
        expect(editor.commands.tools.handleRotation.runAlone()).toBe(true);
        expect(editor.commands.tools.handlePosition.runAlone()).toBe(true);
        expect(editor.workspace.handleModes).toEqual({position: "center", rotation: "local"});
    });

    test("Local/Global is disabled when it would not change the handles", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(editor.commands.tools.handleRotation.stateAlone().reason).toBe(HANDLE_ROTATION_UNROTATED_REASON);
        editor.workspace.selectionRotated = true;
        editor.workspace.tool = "rotate";
        expect(editor.commands.tools.handleRotation.stateAlone().reason).toBe(HANDLE_ROTATION_MOVE_ONLY_REASON);
        editor.workspace.tool = "move";
        expect(editor.commands.tools.handleRotation.stateAlone().enabled).toBe(true);
    });

    test("Play and Pause unlock the session's audio only when they start the game running", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(editor.commands.play.play.runAlone()).toBe(true);
        editor.workspace.mode = "play";
        expect(editor.commands.play.pause.runAlone()).toBe(true);
        editor.workspace.mode = "paused";
        expect(editor.commands.play.pause.runAlone()).toBe(true);
        expect(editor.commands.play.play.runAlone()).toBe(true);
        expect(editor.calls).toEqual(["unlockAudio", "setMode play", "setMode paused", "unlockAudio", "setMode play", "setMode edit"]);
    });

    test("Snap toggles snapping on and off", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(editor.commands.tools.snap.stateAlone().checked).toBe(false);
        expect(editor.commands.tools.snap.runAlone()).toBe(true);
        expect(editor.workspace.snapEnabled).toBe(true);
        expect(editor.commands.tools.snap.stateAlone().checked).toBe(true);
    });

    test("Project Settings… waits for the game, then opens the window", () => {
        const editor = fakeEditor();
        expect(action(menuNamed(menuBarItems(editor), "File"), "Project Settings…").title).toBe(WAITING_REASON);
        editor.mount();
        const settings = action(menuNamed(menuBarItems(editor), "File"), "Project Settings…");
        expect(settings.disabled).toBe(false);
        settings.run();
        expect(editor.calls).toEqual(["openProjectSettings"]);
    });

    test("Build… waits for the game, then opens the build window", () => {
        const editor = fakeEditor();
        expect(action(menuNamed(menuBarItems(editor), "File"), "Build…").title).toBe(WAITING_REASON);
        editor.mount();
        const build = action(menuNamed(menuBarItems(editor), "File"), "Build…");
        expect(build.disabled).toBe(false);
        build.run();
        expect(editor.calls).toEqual(["openBuildWindow"]);
    });

    test("before the game connects, editing commands wait while window, palette and help commands work", () => {
        const editor = fakeEditor();
        const menus = menuBarItems(editor);
        expect([action(menuNamed(menus, "File"), "Save").disabled, action(menuNamed(menus, "File"), "Save").title]).toEqual([true, WAITING_REASON]);
        expect(action(menuNamed(menus, "Edit"), "Undo").title).toBe(WAITING_REASON);
        for (const [menu, label] of [["Window", "Console"], ["Window", "Reset Layout"], ["Help", "Command Palette…"], ["Help", "Keyboard Shortcuts"]]) {
            expect(action(menuNamed(menus, menu), label).disabled).toBe(false);
        }
        action(menuNamed(menus, "Window"), "Console").run();
        expect(action(menuNamed(menus, "Edit"), "Undo History").disabled).toBe(false);
        action(menuNamed(menus, "Edit"), "Undo History").run();
        expect(editor.calls).toEqual(["showPanel console", "showPanel history"]);
    });

    test("Close Project works only when the page can return to the start screen", () => {
        let closed = 0;
        expect(action(menuNamed(menuBarItems(fakeEditor(() => closed++)), "File"), "Close Project").disabled).toBe(false);
        action(menuNamed(menuBarItems(fakeEditor(() => closed++)), "File"), "Close Project").run();
        expect(closed).toBe(1);
        expect(action(menuNamed(menuBarItems(fakeEditor()), "File"), "Close Project").title).toBe(CLOSE_PROJECT_UNAVAILABLE_REASON);
    });

    test("Undo names the action it undoes and is unavailable while the game runs", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(action(menuNamed(menuBarItems(editor), "Edit"), "Undo").title).toBe("Nothing to undo");
        editor.workspace.undoLabel = "Rename";
        expect(action(menuNamed(menuBarItems(editor), "Edit"), "Undo Rename").disabled).toBe(false);
        editor.workspace.mode = "play";
        expect(action(menuNamed(menuBarItems(editor), "Edit"), "Undo Rename").title).toBe("Undo is not available while the game runs; stop it first");
        expect(action(menuNamed(menuBarItems(editor), "Edit"), "Stop").checked).toBe(true);
    });

    test("a read-only guest's editing commands are disabled as a read-only guest, while opening, copying, viewing and Play stay available", () => {
        const editor = fakeEditor();
        editor.mount();
        Object.assign(editor.workspace, {readOnly: true, selection: [FIRST], undoLabel: "Rename", entityClipboard: "{}", projectSelection: [ENEMY_PREFAB]});
        const {file, edit, entity, assets, component, prefab, play} = editor.commands;
        const writing = [file.newScene, file.save, file.saveAs, file.saveAll, file.projectSettings, file.build, file.setStartScene, edit.undo, edit.redo, edit.cut, edit.paste, edit.duplicate, edit.rename, edit.remove,
            entity.createEmpty, entity.createEmptyChild, entity.createCamera, assets.duplicate, assets.remove, assets.importAseprite];
        expect(writing.map(command => [command.id, command.stateAlone().reason])).toEqual(writing.map(command => [command.id, READ_ONLY_GUEST_REASON]));
        const componentTarget = {entities: [FIRST], typeName: "Sprite", first: undefined, resettable: true};
        const prefabTarget = {root: FIRST, sourcePath: ENEMY_PREFAB, overrideCount: 1};
        const targetedReasons = [
            assets.createFolder.stateOf("assets").reason, assets.rename.stateOf(ENEMY_PREFAB).reason, assets.addToScene.stateOf(ENEMY_PREFAB).reason,
            component.reset.stateOf(componentTarget).reason, component.remove.stateOf(componentTarget).reason, prefab.apply.stateOf(prefabTarget).reason, prefab.revert.stateOf(prefabTarget).reason,
        ];
        expect(targetedReasons.every(reason => reason === READ_ONLY_GUEST_REASON)).toBe(true);
        expect([edit.copy.stateAlone().enabled, edit.selectAll.stateAlone().enabled, file.openScene.stateAlone().enabled, assets.open.stateOf({path: ENEMY_PREFAB, kind: "prefab"}).enabled]).toEqual([true, true, true, true]);
        expect(play.play.stateAlone().reason === READ_ONLY_GUEST_REASON).toBe(false);
        editor.workspace.readOnly = false;
        expect([file.save.stateAlone().enabled, edit.remove.stateAlone().enabled]).toEqual([true, true]);
    });

    test("Preview Tweens needs a tween in the selection while editing, then turns into a checked Stop Preview", () => {
        const editor = fakeEditor();
        editor.mount();
        const preview = editor.commands.play.previewTweens;
        expect([preview.id, preview.stateAlone().enabled, preview.stateAlone().reason]).toEqual(["tween.preview", false, NO_TWEEN_SELECTED_REASON]);
        editor.workspace.selectionHasTween = true;
        expect(preview.runAlone()).toBe(true);
        editor.workspace.tweenPreviewing = true;
        editor.workspace.selectionHasTween = false;
        expect([preview.stateAlone().label, preview.stateAlone().checked, preview.stateAlone().enabled]).toEqual([STOP_TWEEN_PREVIEW_LABEL, true, true]);
        expect(action(menuNamed(menuBarItems(editor), "Edit"), STOP_TWEEN_PREVIEW_LABEL).checked).toBe(true);
        expect(boundCommand(editor, key("p", {ctrlKey: true, altKey: true})).runAlone()).toBe(true);
        expect(editor.calls).toEqual(["toggleTweenPreview", "toggleTweenPreview"]);
    });

    test("Preview Tweens is unavailable while the game runs or after the world stopped, and says why", () => {
        const editor = fakeEditor();
        editor.mount();
        editor.workspace.selectionHasTween = true;
        editor.workspace.mode = "play";
        const preview = editor.commands.play.previewTweens;
        expect([preview.stateAlone().reason, preview.explainsWhenDisabled()]).toEqual([PREVIEW_WHILE_PLAYING_REASON, true]);
        editor.workspace.mode = "edit";
        editor.workspace.worldStoppedError = "boom";
        expect(preview.stateAlone().enabled).toBe(false);
        expect(preview.stateAlone().label).toBe(PREVIEW_TWEENS_LABEL);
    });
});

describe("editor shortcuts", () => {
    test("the existing bindings all resolve to their commands", () => {
        const editor = fakeEditor();
        const bound = (event: KeyEventLike): string | undefined => editor.registry.commandFor(keyChordOf(event))?.id;
        expect(bound(key("s", {ctrlKey: true}))).toBe("file.save");
        expect(bound(key("z", {ctrlKey: true}))).toBe("edit.undo");
        expect(bound(key("y", {ctrlKey: true}))).toBe("edit.redo");
        expect(bound(key("Z", {ctrlKey: true, shiftKey: true}))).toBe("edit.redo");
        expect(bound(key("d", {ctrlKey: true}))).toBe("edit.duplicate");
        expect(bound(key("c", {ctrlKey: true}))).toBe("edit.copy");
        expect(bound(key("v", {ctrlKey: true}))).toBe("edit.paste");
        expect(bound(key("p", {ctrlKey: true}))).toBe("play.play");
        expect(bound(key("Delete"))).toBe("edit.delete");
        expect(bound(key("F2"))).toBe("edit.rename");
        expect(bound(key("f"))).toBe("edit.frameSelected");
        expect(["q", "w", "e", "r"].map(letter => bound(key(letter)))).toEqual(["tools.hand", "tools.move", "tools.rotate", "tools.scale"]);
        expect(bound(key("P", {ctrlKey: true, shiftKey: true}))).toBe("help.commandPalette");
        expect(bound(key("p", {ctrlKey: true, altKey: true}))).toBe("tween.preview");
    });

    test("a shortcut acts on the current selection", () => {
        const editor = fakeEditor();
        editor.mount();
        const remove = boundCommand(editor, key("Delete"));
        expect(remove.runAlone()).toBe(false);
        editor.workspace.selection = [FIRST, SECOND];
        expect(remove.runAlone()).toBe(true);
        boundCommand(editor, key("F2")).runAlone();
        expect(editor.calls).toEqual(["destroy 3,7", "beginRename 7"]);
    });

    test("a disabled shortcut explains itself only when the reason is worth a notice", () => {
        const editor = fakeEditor();
        editor.mount();
        const undo = boundCommand(editor, key("z", {ctrlKey: true}));
        expect([undo.stateAlone().enabled, undo.explainsWhenDisabled()]).toEqual([false, false]);
        editor.workspace.mode = "play";
        expect(undo.explainsWhenDisabled()).toBe(true);
        expect(boundCommand(editor, key("S", {ctrlKey: true, shiftKey: true})).explainsWhenDisabled()).toBe(true);
        expect(boundCommand(editor, key("n", {ctrlKey: true})).explainsWhenDisabled()).toBe(true);
        expect(boundCommand(editor, key("Delete")).explainsWhenDisabled()).toBe(false);
    });

    test("Select All takes Ctrl+A only while the hierarchy, the Scene view or nothing has focus", () => {
        const editor = fakeEditor();
        editor.mount();
        const selectAll = keyChordOf(key("a", {ctrlKey: true}));
        const outside = {inTextEntry: false, textEdited: false};
        expect(editor.registry.resolveKey(selectAll, outside).kind).toBe("bound");
        editor.workspace.entityKeysFocused = false;
        expect(editor.registry.resolveKey(selectAll, outside).kind).toBe("passed");
    });
});

describe("editor context menus", () => {
    test("Duplicate and Delete in the palette target the Project panel's selection", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(editor.commands.assets.remove.stateAlone().reason).toBe(NOTHING_SELECTED_IN_PROJECT_REASON);
        editor.workspace.projectSelection = ["art/a.png"];
        expect(editor.commands.assets.remove.runAlone()).toBe(true);
        expect(editor.commands.assets.duplicate.runAlone()).toBe(true);
        expect(editor.calls).toEqual(["remove art/a.png", "duplicate art/a.png"]);
    });

    test("Show in Explorer works only where the host can open the file manager, on the selection or else the shown folder", () => {
        const editor = fakeEditor();
        editor.mount();
        const show = editor.commands.assets.showInExplorer;
        expect(show.stateAlone().reason).toBe(SHOW_IN_EXPLORER_UNAVAILABLE_REASON);
        editor.workspace.showInFolder = true;
        expect(show.runAlone()).toBe(true);
        editor.workspace.projectSelection = ["art/a.png", "art/b.png"];
        expect(show.runAlone()).toBe(true);
        expect(editor.calls).toEqual(["showInExplorer assets", "showInExplorer art/b.png"]);
    });

    test("Create Prefab and Create Script create in the shown folder or the menu's folder", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(editor.commands.assets.createPrefab.runAlone()).toBe(true);
        action((find(items(projectFolderMenu(editor.commands, "src", false)), "Create") as MenuSubmenu).items, "Script").run();
        expect(editor.calls).toEqual(["createPrefab assets", "createScript src"]);
    });

    test("the Game view options toggle and show as checked", () => {
        const editor = fakeEditor();
        editor.mount();
        const maximize = editor.commands.view.gameViewOptions.maximizeOnPlay;
        expect(maximize.stateAlone().checked).toBe(false);
        maximize.runAlone();
        expect(editor.workspace.gameViewOptions.maximizeOnPlay).toBe(true);
        expect(maximize.stateAlone().checked).toBe(true);
        const windowMenu = menuNamed(menuBarItems(editor), "Window");
        action(windowMenu, "Stats").run();
        expect(editor.workspace.gameViewOptions.stats).toBe(true);
    });

    test("the view commands move focus to the Scene or Game view; with the game view maximized the Scene view and Frame Selected are unavailable", () => {
        const editor = fakeEditor();
        editor.mount();
        const {scene, game} = editor.commands.view.views;
        scene.runAlone();
        game.runAlone();
        expect(editor.calls).toEqual(["focusView scene", "focusView game"]);
        editor.workspace.selection = [FIRST];
        editor.commands.view.gameViewOptions.maximizeOnPlay.runAlone();
        expect([scene.stateAlone().enabled, editor.commands.edit.frameSelected.stateAlone().enabled]).toEqual([true, true]);
        editor.workspace.mode = "play";
        expect([scene.stateAlone().enabled, game.stateAlone().enabled, editor.commands.edit.frameSelected.stateAlone().enabled]).toEqual([false, true, false]);
    });
});

describe("scene management commands", () => {
    test("New Scene, Save As, Save All and Open Recent are live and need edit mode", () => {
        const editor = fakeEditor();
        editor.mount();
        openMain(editor);
        editor.scenes.recent = [MAIN_SCENE, LEVEL_SCENE];
        const file = menuNamed(menuBarItems(editor), "File");
        for (const label of ["New Scene", "Save As…", "Save All"]) action(file, label).run();
        expect(labels((find(file, "Open Recent") as MenuSubmenu).items)).toEqual([MAIN_SCENE, LEVEL_SCENE, "-", "Clear Recent Scenes"]);
        action(file, "Open Recent", LEVEL_SCENE).run();
        expect(editor.calls).toEqual(["newScene", "saveAs", "saveAll", `openRecent ${LEVEL_SCENE}`]);
        expect(action(menuNamed(menuBarItems(editor), "File"), "New Scene").shortcut).toBe("Ctrl+N");

        editor.workspace.mode = "play";
        const playing = menuNamed(menuBarItems(editor), "File");
        expect(action(playing, "New Scene").title).toBe(STOP_GAME_REASON);
        expect(action(playing, "Open Scene…").title).toBe(STOP_GAME_REASON);
        expect(action(playing, "Open Recent", MAIN_SCENE).title).toBe(STOP_GAME_REASON);
        expect(action(playing, "Save As…").disabled).toBe(true);
    });

    test("Clear Recent Scenes empties the list and is disabled when it is empty", () => {
        const editor = fakeEditor();
        editor.mount();
        editor.scenes.recent = [MAIN_SCENE];
        action(menuNamed(menuBarItems(editor), "File"), "Open Recent", "Clear Recent Scenes").run();
        expect(editor.scenes.recent).toEqual([]);
        const cleared = action(menuNamed(menuBarItems(editor), "File"), "Open Recent", "Clear Recent Scenes");
        expect([cleared.disabled, cleared.title]).toEqual([true, NO_RECENT_SCENES_REASON]);
    });

    test("the command palette lists each recent scene", () => {
        const editor = fakeEditor();
        editor.mount();
        editor.scenes.recent = [MAIN_SCENE];
        const openRecent = editor.registry.get("file.openRecent");
        expect(openRecent?.paletteChoices().map(choice => choice.state.label)).toEqual([`Open Recent: ${MAIN_SCENE}`]);
    });

    test("Set as Start Scene targets the active scene, is checked on the start scene and refuses untitled scenes and prefabs", () => {
        const editor = fakeEditor();
        editor.mount();
        const reasonOf = (): string | undefined => action(menuNamed(menuBarItems(editor), "File"), "Set as Start Scene").title;
        expect(reasonOf()).toBe(UNSAVED_START_SCENE_REASON);
        openMain(editor);
        action(menuNamed(menuBarItems(editor), "File"), "Set as Start Scene").run();
        expect(editor.calls).toEqual([`setStartScene ${MAIN_SCENE}`]);
        editor.scenes.startScene = MAIN_SCENE;
        const start = action(menuNamed(menuBarItems(editor), "File"), "Set as Start Scene");
        expect([start.checked, start.title]).toEqual([true, ALREADY_START_SCENE_REASON]);
        const prefabTab = editor.scenes.tabs.add("prefab", editor.scenes.tabs.active.key);
        prefabTab.scenes.push(editor.scenes.tabs.entry(ENEMY_PREFAB, 3));
        editor.scenes.tabs.activate(prefabTab);
        expect(reasonOf()).toBe(PREFAB_START_SCENE_REASON);
    });

    test("Open Scene Additive refuses prefab tabs, non-scene files and scenes that are already open", () => {
        const editor = fakeEditor();
        editor.mount();
        openMain(editor);
        const additive = (path: string, kind: "scene" | "prefab") => action(items(projectItemMenu(editor.commands, {path, kind})), "Open Scene Additive");
        additive(LEVEL_SCENE, "scene").run();
        expect(editor.calls).toEqual([`openSceneAdditive ${LEVEL_SCENE}`]);
        expect(additive(MAIN_SCENE, "scene").disabled).toBe(true);
        expect(labels(items(projectItemMenu(editor.commands, {path: ENEMY_PREFAB, kind: "prefab"})))).toEqual(["Open", "Add to Scene", "-", "Show in Explorer", "-", "Rename", "Duplicate", "Delete"]);
        const prefabTab = editor.scenes.tabs.add("prefab", editor.scenes.tabs.active.key);
        prefabTab.scenes.push(editor.scenes.tabs.entry(ENEMY_PREFAB, 3));
        editor.scenes.tabs.activate(prefabTab);
        expect(additive(LEVEL_SCENE, "scene").title).toBe(PREFAB_TAB_SCENES_REASON);
    });
});
