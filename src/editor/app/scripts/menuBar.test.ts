import {afterEach, beforeEach, describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {App, createSystems, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {UiDock, UiEvents, UiLayout, UiMenuBar} from "@jsengine/engine/ui";
import type {UiMenuItem} from "@jsengine/engine/ui";
import {NO_BLUEPRINT_CANVAS_REASON, NO_BLUEPRINT_OPEN_REASON} from "../../model/blueprints";
import {editorSessionOf} from "../../model/editorSession";
import {FakeEditorWorld} from "../../model/fakeEditorWorld";
import {FakeProjectWorldSession} from "../../model/fakeProjectWorldSession";
import {NO_PROJECT_OPEN_REASON} from "../../model/projectClosing";
import {WAITING_REASON} from "../../model/workspaceCommandScope";
import type {ProjectEntry, ProjectFileSystem} from "../../project/projectFileSystem";
import {editorAppDockLayout} from "./appDockLayout";
import {EditorAppDock} from "./components";
import {EditorAppProject} from "./editorAppProject";
import {NO_APP_TO_QUIT_REASON} from "./editorAppUi";
import {CLOSED_MENU_REFRESH_MS, EditorAppMenuBarSystem} from "./menuBar";
import {EditorAppMenuBar} from "./menuComponents";

const NO_POSITION = 0;
const PROJECT = {name: "Fixture", startScene: null};
const NO_ENTRIES: readonly ProjectEntry[] = [];
const FILES = {rootLabel: "fixture", list: () => Promise.resolve(NO_ENTRIES)} as unknown as ProjectFileSystem;
const SEPARATOR_LABEL = "-";
const BLUEPRINT_MENU = 4;
const WORKSPACE_START_TIMEOUT_MS = 5000;

interface ItemLook {
    readonly shortcut: string | undefined;
    readonly disabled: boolean;
    readonly reason: string | undefined;
}

function settled(): Promise<void> {
    return new Promise(done => setTimeout(done, 0));
}

describe("EditorAppMenuBarSystem (the DOM editor's menu bar, built from the shared command registry)", () => {
    let world: World;
    let project: EditorAppProject;
    let bar: Entity;

    function itemNamed(menuLabel: string, label: string): UiMenuItem {
        const menu = world.entityManager.getComponent<UiMenuBar>(bar, UiMenuBar)!.menus.find(candidate => candidate.label === menuLabel);
        const item = menu?.items.find(candidate => candidate.label === label);
        if (item === undefined) throw new Error(`the ${menuLabel} menu has no item ${label}`);
        return item;
    }

    function look(menuLabel: string, label: string): ItemLook {
        const item = itemNamed(menuLabel, label);
        return {shortcut: item.shortcut, disabled: item.disabled === true, reason: item.disabledReason};
    }

    async function choose(menuLabel: string, label: string): Promise<void> {
        world.resources.getOrCreate(UiEvents).emit("choose", bar, bar, NO_POSITION, NO_POSITION).id = itemNamed(menuLabel, label).id;
        world.step();
        await settled();
        world.step();
    }

    beforeEach(() => {
        world = new World({platform: new MemoryPlatform()});
        createSystems(world, [EditorAppMenuBarSystem]);
        project = world.resources.getOrCreate(EditorAppProject);
        bar = world.entityManager.createEntity("bar", [new UiMenuBar(), Object.assign(new UiLayout(), {direction: "row"}), new EditorAppMenuBar()]);
        world.step();
    });

    afterEach(() => project.dispose());

    test("the menus follow the DOM editor's layout with shortcut texts, and unavailable commands are disabled with their reasons", () => {
        const menus = world.entityManager.getComponent<UiMenuBar>(bar, UiMenuBar)!.menus;
        expect(menus.map(menu => menu.label)).toEqual(["File", "Edit", "Assets", "Entity", "Blueprint", "Window", "Help"]);
        expect(menus[1].items.map(item => item.kind === "separator" ? SEPARATOR_LABEL : item.label)).toEqual([
            "Undo", "Redo", "Undo History", "-", "Cut", "Copy", "Paste", "Duplicate", "Rename", "Delete", "-", "Select All", "Frame Selected", "-", "Play", "Pause", "Step", "Preview Tweens", "-", "Preferences…",
        ]);
        expect(look("Edit", "Undo")).toEqual({shortcut: "Ctrl+Z", disabled: true, reason: WAITING_REASON});
        expect(look("File", "Open Scene…")).toEqual({shortcut: "Ctrl+O", disabled: true, reason: WAITING_REASON});
        expect(look("File", "Close Project")).toEqual({shortcut: undefined, disabled: true, reason: NO_PROJECT_OPEN_REASON});
        expect(menus[0].items.slice(-2).map(item => item.kind === "separator" ? SEPARATOR_LABEL : item.label)).toEqual(["-", "Quit"]);
        expect(look("File", "Quit")).toEqual({shortcut: "Ctrl+Q", disabled: true, reason: NO_APP_TO_QUIT_REASON});
        expect(look("Help", "Keyboard Shortcuts")).toEqual({shortcut: undefined, disabled: false, reason: undefined});
        expect(look("Help", "Command Palette…")).toEqual({shortcut: "Ctrl+Shift+P", disabled: false, reason: undefined});
        expect(menus[BLUEPRINT_MENU].items.map(item => item.kind === "separator" ? SEPARATOR_LABEL : item.label)).toEqual([
            "Add Node…", "-", "Copy", "Paste", "Duplicate", "Delete", "-", "Select All", "Frame", "Frame All", "-", "Zoom In", "Zoom Out", "Reset Zoom", "-", "Toggle Breakpoint", "-", "Save Blueprint",
        ]);
        expect(look("Blueprint", "Add Node…")).toEqual({shortcut: undefined, disabled: true, reason: NO_BLUEPRINT_CANVAS_REASON});
        expect(look("Blueprint", "Zoom In")).toEqual({shortcut: "Ctrl+=", disabled: true, reason: NO_BLUEPRINT_CANVAS_REASON});
        expect(look("Blueprint", "Save Blueprint")).toEqual({shortcut: undefined, disabled: true, reason: NO_BLUEPRINT_OPEN_REASON});
    });

    test("choosing Entity > Create Empty runs the command against the project's world", async () => {
        const editorWorld = new FakeEditorWorld();
        const session = new FakeProjectWorldSession("pixels");
        session.editorSession = editorSessionOf({client: editorWorld.client, events: project.workspaceHost.events}, {files: FILES, project: PROJECT});
        project.session = session;
        project.worldChanged("started");
        await project.workspaceHost.whenSettled();
        world.step(CLOSED_MENU_REFRESH_MS);
        expect(look("Entity", "Create Empty").disabled).toBe(false);
        await choose("Entity", "Create Empty");
        expect(editorWorld.requests.some(request => request.op === "createEntity")).toBe(true);
    }, WORKSPACE_START_TIMEOUT_MS);

    test("File > Quit quits the app that runs the editor's world, after the frame", async () => {
        const platform = new MemoryPlatform();
        project.dispose();
        world = new App({platform}).createWorld();
        createSystems(world, [EditorAppMenuBarSystem]);
        project = world.resources.getOrCreate(EditorAppProject);
        bar = world.entityManager.createEntity("bar", [new UiMenuBar(), Object.assign(new UiLayout(), {direction: "row"}), new EditorAppMenuBar()]);
        world.step();
        expect(look("File", "Quit").disabled).toBe(false);
        await choose("File", "Quit");
        expect(platform.quitCount).toBe(1);
    });

    test("Window reopens a closed panel in the dock", async () => {
        const dock = world.entityManager.createEntity("dock", [Object.assign(new UiDock(), {layout: editorAppDockLayout()}), new EditorAppDock()]);
        world.step();
        project.ui.closePanel("console");
        expect(project.ui.panelOpen("console")).toBe(false);
        await choose("Window", "Console");
        expect([project.ui.panelOpen("console"), world.entityManager.exists(dock)]).toEqual([true, true]);
    });
});
