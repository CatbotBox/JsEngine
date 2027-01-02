import type {Entity} from "../../engine/core";
import {describe, expect, test} from "../../engine/testing/harness";
import type {EditorFieldValue} from "../editorProtocol";
import {NOT_IMPORTABLE_AS_ASEPRITE_REASON} from "./asepriteImport";
import {commandEntry} from "./commandMenuEntries";
import type {MenuEntry} from "./commandMenuEntries";
import {EXTRACT_ONE_ENTITY_REASON, INLINE_ONE_ENTITY_REASON} from "./componentCommands";
import {componentMenu} from "./componentMenus";
import {NOTHING_SELECTED_IN_PROJECT_REASON} from "./assetCommands";
import {PANEL_ALREADY_OPEN_REASON, PANEL_CLOSED_REASON} from "./windowCommands";
import {hierarchyMenu, sceneMenu} from "./hierarchyMenus";
import {LAST_TAB_REASON} from "./sceneCommands";
import {STOP_GAME_REASON} from "./workspaceCommandScope";
import {action, fakeEditor, find, FIRST, menuItemsOf, labels, LEVEL_SCENE, menuBarItems, menuNamed, openMain, SECOND, sceneEntry} from "./editorCommandsTestHarness";
import type {MenuItem, MenuSubmenu} from "./editorCommandsTestHarness";
import {dockTabMenu, sceneTabMenu, snapMenu} from "./editorMenus";
import type {ProjectFileKind} from "./projectFiles";
import {projectFolderMenu, projectItemMenu} from "./projectMenus";
import {LAST_LOADED_SCENE_REASON} from "./sceneDocuments";
import type {DockPanelId} from "../project/dockPanelIds";

const LEVEL_SCENE_ID = 2;

describe("editor menu bar", () => {
    test("the menus and their items follow the Unity/Godot layout", () => {
        const menus = menuBarItems(fakeEditor());
        expect([...menus.keys()]).toEqual(["File", "Edit", "Assets", "Entity", "Window", "Help"]);
        expect(labels(menuNamed(menus, "File"))).toEqual([
            "New Scene", "Open Scene…", "Open Recent", "-", "Save", "Save As…", "Save All", "-", "Set as Start Scene", "Project Settings…", "Build…", "Export Project as Zip…", "-", "Close Project",
        ]);
        expect(labels(menuNamed(menus, "Edit"))).toEqual([
            "Undo", "Redo", "Undo History", "-", "Cut", "Copy", "Paste", "Duplicate", "Rename", "Delete", "-", "Select All", "Frame Selected", "-", "Play", "Pause", "Step", "Preview Tweens", "-", "Preferences…",
        ]);
        expect(labels(menuNamed(menus, "Assets"))).toEqual(["Create", "-", "Show in Explorer", "Refresh"]);
        expect(labels((find(menuNamed(menus, "Assets"), "Create") as MenuSubmenu).items)).toEqual(["Folder", "Scene", "Prefab", "Script", "Blueprint", "-", "Resource", "Data Asset"]);
        expect(labels(menuNamed(menus, "Entity"))).toEqual([
            "Create Empty", "Create Empty Child", "-", "Camera", "Sprite", "Tile Map", "Text", "Mesh", "-", "Directional Light", "Point Light", "Ambient Light",
        ]);
        expect(labels(menuNamed(menus, "Window"))).toEqual([
            "Maximize on Play", "Stats", "Others' Selections", "-", "Scene", "New Scene View", "Game", "UI", "Blueprint", "Code", "Hierarchy", "System Hierarchy", "Inspector", "Entity Systems", "-", "Project", "Console", "History", "Settings", "Data Assets", "Network", "-", "Reset Layout",
        ]);
        expect(labels(menuNamed(menus, "Help"))).toEqual(["Command Palette…", "Keyboard Shortcuts"]);
    });

    test("a dock tab's menu closes, maximizes and adds closed panels beside it, after the panel's own entries", () => {
        const editor = fakeEditor();
        const tabMenu = (panel: DockPanelId, closed: readonly DockPanelId[], leading: readonly MenuEntry[] = []): MenuItem[] => menuItemsOf(dockTabMenu(editor.commands, panel, closed, leading));
        expect(labels(tabMenu("console", ["inspector", "history"]))).toEqual(["Close Tab", "Maximize", "-", "Float Tab", "Dock Tab", "-", "Add Tab"]);
        expect(labels((find(tabMenu("console", ["inspector", "history"]), "Add Tab") as MenuSubmenu).items)).toEqual(["Inspector", "History"]);
        expect(labels(tabMenu("game", [], [commandEntry(editor.commands.help.keyboardShortcuts)]))).toEqual(["Keyboard Shortcuts", "-", "Close Tab", "Maximize", "-", "Float Tab", "Dock Tab", "-", "Add Tab"]);
        action(tabMenu("console", []), "Maximize").run();
        expect(action(tabMenu("console", []), "Maximize").checked).toBe(true);
        expect(action(tabMenu("project", []), "Maximize").checked).toBe(false);
        action(tabMenu("console", []), "Close Tab").run();
        expect([action(tabMenu("console", []), "Close Tab").disabled, action(tabMenu("console", []), "Close Tab").title]).toEqual([true, PANEL_CLOSED_REASON]);
        action(tabMenu("project", ["console"]), "Add Tab", "Console").run();
        expect(editor.calls).toEqual(["closePanel console", "addPanelBeside console project"]);
        expect(action(tabMenu("project", ["console"]), "Add Tab", "Console").title).toBe(PANEL_ALREADY_OPEN_REASON);
    });
});

describe("editor context menus", () => {
    test("the hierarchy menu acts on the right-clicked entity and the selection; empty space disables both", () => {
        const editor = fakeEditor();
        editor.mount();
        const menu = menuItemsOf(hierarchyMenu(editor.commands, SECOND, [FIRST, SECOND]));
        expect(labels(menu)).toEqual(["Create Empty", "Create Empty Child", "-", "Cut", "Copy", "Paste", "Duplicate", "Rename", "Delete"]);
        action(menu, "Create Empty Child").run();
        action(menu, "Rename").run();
        action(menu, "Delete").run();
        expect(editor.calls).toEqual(["createEmpty 7", "beginRename 7", "destroy 3,7"]);
        const empty = menuItemsOf(hierarchyMenu(editor.commands, undefined, []));
        expect(["Create Empty Child", "Copy", "Rename", "Delete"].map(label => action(empty, label).disabled)).toEqual([true, true, true, true]);
        expect(action(empty, "Paste").title).toBe("Nothing copied yet");
    });

    test("project folder menus offer rename and delete except on the root, and create in that folder", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(labels(menuItemsOf(projectFolderMenu(editor.commands, "", true)))).toEqual(["New Folder", "New Scene", "New Blueprint", "Create", "-", "Show in Explorer"]);
        const folder = menuItemsOf(projectFolderMenu(editor.commands, "art", false));
        expect(labels(folder)).toEqual(["New Folder", "New Scene", "New Blueprint", "Create", "-", "Show in Explorer", "-", "Rename", "Duplicate", "Delete"]);
        expect(labels((find(folder, "Create") as MenuSubmenu).items)).toEqual(["Prefab", "Script", "-", "Resource", "Data Asset"]);
        expect(labels((find(folder, "Create", "Data Asset") as MenuSubmenu).items)).toEqual(["SwarmTuning"]);
        action(folder, "New Folder").run();
        action(folder, "New Blueprint").run();
        expect(editor.calls).toEqual(["createFolder art", "createBlueprint art"]);
    });

    test("project item menus open documents, offer both editors for scripts where an external one can open, and add assets to the scene", () => {
        const editor = fakeEditor();
        editor.mount();
        expect(labels(menuItemsOf(projectItemMenu(editor.commands, {path: "a.scene.json", kind: "scene"})))).toEqual(["Open", "Open Scene Additive", "Set as Start Scene", "-", "Show in Explorer", "-", "Rename", "Duplicate", "Delete"]);
        expect(labels(menuItemsOf(projectItemMenu(editor.commands, {path: "a.png", kind: "image"})))).toEqual(["Add to Scene", "Create Tile Set", "-", "Show in Explorer", "-", "Rename", "Duplicate", "Delete"]);
        const openings = (path: string, kind: ProjectFileKind): (string | undefined)[] => {
            const shown = labels(menuItemsOf(projectItemMenu(editor.commands, {path, kind})));
            return shown.slice(0, shown.indexOf("-"));
        };
        expect([openings("game.ts", "code"), openings("notes.txt", "other"), openings("a.blueprint.json", "blueprint")]).toEqual([["Open"], ["Open"], ["Open"]]);
        expect(labels(menuItemsOf(projectItemMenu(editor.commands, {path: "a.wav", kind: "audio"})))[0]).toBe("Show in Explorer");
        editor.workspace.openExternally = true;
        expect([openings("game.ts", "code"), openings("notes.txt", "other"), openings("a.blueprint.json", "blueprint"), openings("a.wav", "audio")])
            .toEqual([["Open", "Open in Code Panel"], ["Open", "Open in Code Panel"], ["Open", "Open in External Editor"], ["Open in External Editor"]]);
        const code = menuItemsOf(projectItemMenu(editor.commands, {path: "game.ts", kind: "code"}));
        for (const label of ["Open", "Open in Code Panel"]) action(code, label).run();
        expect(editor.calls).toEqual(["open game.ts", "open in code panel game.ts"]);
    });

    test("a .json file of no other kind offers Import Aseprite Animation, which the palette runs on the Project selection", () => {
        const editor = fakeEditor();
        editor.mount();
        const json = menuItemsOf(projectItemMenu(editor.commands, {path: "art/hero.json", kind: "other"}));
        expect(labels(json)).toEqual(["Open", "Import Aseprite Animation", "-", "Show in Explorer", "-", "Rename", "Duplicate", "Delete"]);
        action(json, "Import Aseprite Animation").run();
        expect(labels(menuItemsOf(projectItemMenu(editor.commands, {path: "art/hero.spriteanim.json", kind: "spriteAnimation"}))).includes("Import Aseprite Animation")).toBe(false);
        expect(labels(menuItemsOf(projectItemMenu(editor.commands, {path: "notes.txt", kind: "other"}))).includes("Import Aseprite Animation")).toBe(false);
        const command = editor.commands.assets.importAseprite;
        expect(command.stateAlone().reason).toBe(NOTHING_SELECTED_IN_PROJECT_REASON);
        editor.workspace.projectSelection = ["art/hero.png"];
        expect(command.stateAlone().reason).toBe(NOT_IMPORTABLE_AS_ASEPRITE_REASON);
        editor.workspace.projectSelection = ["art/hero.png", "art/walk.json"];
        expect(command.runAlone()).toBe(true);
        expect(editor.calls).toEqual(["importAsepriteAnimation art/hero.json", "importAsepriteAnimation art/walk.json"]);
    });

    test("project item menus act on the whole selection when the clicked item is in it, else on the clicked item", () => {
        const editor = fakeEditor();
        editor.mount();
        const selection = ["a.png", "b.png"];
        const inSelection = menuItemsOf(projectItemMenu(editor.commands, {path: "a.png", kind: "image"}, selection));
        expect(action(inSelection, "Delete 2 items").disabled).toBe(false);
        action(inSelection, "Duplicate 2 items").run();
        action(menuItemsOf(projectItemMenu(editor.commands, {path: "c.png", kind: "image"}, selection)), "Delete").run();
        expect(editor.calls).toEqual(["duplicate a.png,b.png", "remove c.png"]);
    });
});

describe("toolbar menus", () => {
    test("the snap menu lists each step kind's presets and checks the current step", () => {
        const editor = fakeEditor();
        editor.mount();
        const snap = menuItemsOf(snapMenu(editor.commands));
        expect(labels(snap)).toEqual(["Move (2D) step", "Move (3D) step", "Rotate step", "Scale step"]);
        expect(action(snap, "Rotate step", "15°").checked).toBe(true);
        action(snap, "Rotate step", "45°").run();
        expect(editor.workspace.snapSteps.rotateDegrees).toBe(45);
        expect(action(menuItemsOf(snapMenu(editor.commands)), "Rotate step", "45°").checked).toBe(true);
    });
});

describe("scene management commands", () => {
    test("the hierarchy scene menu acts on its scene and keeps the last loaded scene", () => {
        const editor = fakeEditor();
        editor.mount();
        const main = openMain(editor);
        const mainMenu = menuItemsOf(sceneMenu(editor.commands, main));
        expect(labels(mainMenu)).toEqual(["Set Active Scene", "-", "Save Scene", "Save Scene As…", "-", "Unload Scene", "Remove Scene", "-", "Set as Start Scene"]);
        expect(action(mainMenu, "Set Active Scene").checked).toBe(true);
        expect(action(mainMenu, "Unload Scene").title).toBe(LAST_LOADED_SCENE_REASON);
        expect(action(mainMenu, "Remove Scene").title).toBe(LAST_LOADED_SCENE_REASON);

        const level = sceneEntry(editor, LEVEL_SCENE, LEVEL_SCENE_ID);
        const levelMenu = menuItemsOf(sceneMenu(editor.commands, level));
        for (const label of ["Set Active Scene", "Save Scene", "Save Scene As…", "Unload Scene", "Remove Scene"]) action(levelMenu, label).run();
        expect(editor.calls).toEqual([`setActiveScene ${LEVEL_SCENE}`, `saveEntry ${LEVEL_SCENE}`, `saveEntryAs ${LEVEL_SCENE}`, `unloadScene ${LEVEL_SCENE}`, `removeScene ${LEVEL_SCENE}`]);
        expect(action(menuItemsOf(sceneMenu(editor.commands, main)), "Unload Scene").disabled).toBe(false);

        level.loaded = false;
        level.sceneId = null;
        const unloaded = menuItemsOf(sceneMenu(editor.commands, level));
        expect(labels(unloaded)).toEqual(["Set Active Scene", "-", "Save Scene", "Save Scene As…", "-", "Load Scene", "Remove Scene", "-", "Set as Start Scene"]);
        action(unloaded, "Load Scene").run();
        expect(editor.calls[editor.calls.length - 1]).toBe(`loadScene ${LEVEL_SCENE}`);
        expect(action(unloaded, "Set Active Scene").disabled).toBe(true);

        editor.workspace.mode = "play";
        expect(action(menuItemsOf(sceneMenu(editor.commands, main)), "Save Scene").title).toBe(STOP_GAME_REASON);
    });

    test("a tab menu saves the active tab and closes any tab but the last", () => {
        const editor = fakeEditor();
        editor.mount();
        openMain(editor);
        const first = editor.scenes.tabs.active;
        expect(action(menuItemsOf(sceneTabMenu(editor.commands, first, true)), "Close Tab").title).toBe(LAST_TAB_REASON);
        const second = editor.scenes.tabs.add("scene", undefined);
        second.scenes.push(editor.scenes.tabs.entry(LEVEL_SCENE, null));
        expect(labels(menuItemsOf(sceneTabMenu(editor.commands, first, true)))).toEqual(["Save", "Save As…", "-", "Close Tab"]);
        expect(labels(menuItemsOf(sceneTabMenu(editor.commands, second, false)))).toEqual(["Close Tab"]);
        action(menuItemsOf(sceneTabMenu(editor.commands, second, false)), "Close Tab").run();
        expect(editor.calls).toEqual(["closeTab level"]);
    });

    test("a component menu offers Extract for an inline image or pattern and Inline for a pattern file, on one entity while editing", () => {
        const editor = fakeEditor();
        editor.mount();
        const plainEntries = ["Reset", "Remove Component", "-", "Copy Component Values", "Paste Component Values"];
        const menuOf = (fields: Record<string, EditorFieldValue>, entities: readonly Entity[] = [FIRST]) =>
            menuItemsOf(componentMenu(editor.commands.component, {entities, typeName: "Sprite", first: {typeName: "Sprite", inspectable: true, inferred: false, fields}}));
        const inlineImage = {image: {inline: {width: 2, height: 2}}, tint: "#ffffff"};
        const patterns = {image: {rows: ["#"], palette: [{char: "#", rgb: "#ffffff"}]}, mask: {path: "art/mask.pattern.json"}};
        expect([{tint: "#ffffff"}, inlineImage, patterns].map(fields => labels(menuOf(fields)))).toEqual([
            plainEntries,
            [...plainEntries, "-", "Extract image to File…"],
            [...plainEntries, "-", "Extract image to File…", "Inline mask Pattern File"],
        ]);
        const reasons = (entities: readonly Entity[]) => ["Extract image to File…", "Inline mask Pattern File"].map(label => action(menuOf(patterns, entities), label).title);
        expect(reasons([FIRST, SECOND])).toEqual([EXTRACT_ONE_ENTITY_REASON, INLINE_ONE_ENTITY_REASON]);
        editor.workspace.mode = "play";
        expect(reasons([FIRST])).toEqual([STOP_GAME_REASON, STOP_GAME_REASON]);
        editor.workspace.mode = "edit";
        action(menuOf(patterns), "Inline mask Pattern File").run();
        action(menuOf(inlineImage), "Extract image to File…").run();
        expect(editor.calls).toEqual([`inlinePatternFile ${FIRST} Sprite.mask`, `extractInlineImage ${FIRST} Sprite.image`]);
    });
});
