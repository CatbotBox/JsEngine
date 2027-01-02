import {GUEST_TEXTS} from "../../model/guestAccess";
import {describe, expect, MemoryPlatform, test} from "@jsengine/engine/testing";
import {NULL_ENTITY, World} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Key, NO_MODIFIERS} from "@jsengine/engine/input";
import type {KeyDownEvent, Modifiers} from "@jsengine/engine/input";
import {Parent} from "@jsengine/engine/translation";
import {UiFocus, UiShortcut, UiTextField} from "@jsengine/engine/ui";
import type {EditorWorkspace} from "../../model/editorWorkspace";
import {READ_ONLY_GUEST_REASON} from "../../model/guestAccess";
import {MemoryEditorStorage} from "../../model/memoryEditorStorage";
import {StoredGameViewAspect} from "../../model/storedGameViewAspect";
import {commandKeyOf, EditorAppCommandKeys} from "./commandKeys";
import {EditorAppGameView, EditorAppHierarchy} from "./components";
import {EditorAppCommands} from "./editorAppCommands";
import {EditorAppDialogs} from "./editorAppDialogs";
import {EditorAppCode} from "./editorAppCode";
import {EditorAppProject} from "./editorAppProject";
import {EditorAppUi} from "./editorAppUi";
import {gameTargetOptionsOf} from "./projectTargets";
import type {PlayControls} from "../../model/playCommands";
import {REFUSED_NAME_PAUSE_MS} from "./refusedRename";
import type {EditorAppSceneViews} from "./sceneViews";

const CTRL: Modifiers = {...NO_MODIFIERS, ctrl: true};
const SELECTED = 7 as Entity;
const NOT_REPEATED = false;
const NO_PROJECT_PANEL = undefined;
const IDLE_PLAY: PlayControls = {mode: "edit", playProblem: undefined, pauseProblem: undefined, stepProblem: undefined, togglePlay: () => undefined, togglePause: () => undefined, step: () => undefined};

function keyDown(key: Key, modifiers: Modifiers = NO_MODIFIERS): KeyDownEvent {
    return {type: "keyDown", key, repeat: NOT_REPEATED, ...modifiers};
}

function fixture() {
    const platform = new MemoryPlatform(), world = new World({platform});
    const entityManager = world.entityManager;
    const calls: string[] = [];
    const workspace = {
        closed: false, recording: true, mode: "edit", entities: [], selection: [SELECTED], primary: SELECTED, sceneViewShown: true,
        undo: {canUndo: true, canRedo: false, undoLabel: "Rename", redoLabel: undefined},
        undoLast: () => calls.push("undo"),
        copy: (entities: readonly Entity[]) => calls.push(`copy ${entities.join(",")}`),
        destroy: (entities: readonly Entity[]) => calls.push(`destroy ${entities.join(",")}`),
        notice: (level: string, text: string) => calls.push(`${level}: ${text}`),
        setTool: (tool: string) => calls.push(`tool ${tool}`),
    } as unknown as EditorWorkspace;
    const sceneViews = {
        capturesKeys: false,
        selectionRotated: false,
        focusSelection: () => {
            calls.push("frame");
            return Promise.resolve();
        },
    } as unknown as EditorAppSceneViews;
    const commands = new EditorAppCommands({workspaceOrNone: () => workspace, projectOrNone: () => NO_PROJECT_PANEL, dataAssetsOrNone: () => undefined,
            exporting: {exportZip: () => undefined, exportZipProblem: () => undefined, runProjectCode: () => undefined, offersProjectCode: () => false}, worldTroubleOrNone: () => undefined, serverTrouble: {prompts: new EditorAppProject().prompts, controlsOrNone: () => undefined, notice: () => undefined}, play: () => IDLE_PLAY, buildUnavailableReason: () => undefined, codeBroken: () => false, closeProject: () => undefined, closeProjectProblem: () => undefined, gameViewAspect: new StoredGameViewAspect(() => new MemoryEditorStorage()), gameTarget: gameTargetOptionsOf(new EditorAppProject()), sceneViews, blueprints: new EditorAppProject().blueprints, code: new EditorAppCode()}, new EditorAppUi(() => {
        throw new Error("the command keys test opens no palette");
    }, new EditorAppDialogs(), sceneViews, () => {
        throw new Error("the command keys test quits nothing");
    }));
    const keys = new EditorAppCommandKeys(world, commands, () => workspace);
    const hierarchy = entityManager.createEntity("hierarchy", [new EditorAppHierarchy()]);
    const consoleRows = entityManager.createEntity("consoleRows", [Object.assign(new UiShortcut(), {chord: "Ctrl+C", name: "console.copy"})]);
    const gameView = entityManager.createEntity("gameView", [new EditorAppGameView()]);
    const search = entityManager.createEntity("search", [new Parent(hierarchy), new UiTextField()]);
    const focus = world.resources.getOrCreate(UiFocus);
    return {world, platform, workspace, calls, commands, keys, hierarchy, consoleRows, gameView, search, focus};
}

describe("EditorAppCommandKeys (editor shortcuts through the shared command registry)", () => {
    test("engine keys become the registry's key names, arrows spelled the browser's way", () => {
        expect(commandKeyOf(keyDown(Key.Z, CTRL))).toEqual({key: "z", ctrlKey: true, metaKey: false, shiftKey: false, altKey: false});
        expect([Key.Up, Key.F2, Key.Delete].map(key => commandKeyOf(keyDown(key)).key)).toEqual(["ArrowUp", "f2", "delete"]);
    });

    test("with the Hierarchy or nothing focused, Ctrl+Z undoes, Ctrl+C copies and Delete deletes the selection", () => {
        const {keys, calls, commands, hierarchy} = fixture();
        expect(keys.keyDown(keyDown(Key.Z, CTRL), hierarchy)).toBe(true);
        expect(commands.entityKeysFocused).toBe(true);
        expect(keys.keyDown(keyDown(Key.C, CTRL), NULL_ENTITY)).toBe(true);
        expect(keys.keyDown(keyDown(Key.Delete), hierarchy)).toBe(true);
        expect(keys.keyDown(keyDown(Key.J), hierarchy)).toBe(false);
        expect(calls).toEqual(["undo", `copy ${SELECTED}`, `destroy ${SELECTED}`]);
    });

    test("a rename that a guest may not do says so, and the letters typed after it are no tool shortcuts; after a pause they are again", () => {
        const {keys, calls, hierarchy, search, workspace, platform} = fixture();
        const typed = (...typedKeys: readonly Key[]): readonly boolean[] => typedKeys.map(key => keys.keyDown(keyDown(key), hierarchy));
        Object.assign(workspace, {readOnly: true, readOnlyTexts: GUEST_TEXTS});
        typed(Key.F2);
        expect(calls.splice(0)).toEqual([`warn: Rename: ${READ_ONLY_GUEST_REASON}`]);
        expect([typed(Key.Shift, Key.W, Key.E, Key.Space, Key.R, Key.Backspace), keys.keyDown(keyDown(Key.W), search), typed(Key.W, Key.Enter), calls.splice(0)]).toEqual([[false, true, true, true, true, true], false, [true, true], []]);
        typed(Key.W, Key.F2, Key.W);
        platform.advance(REFUSED_NAME_PAUSE_MS + 1);
        typed(Key.E, Key.F2, Key.Escape, Key.R, Key.F2);
        keys.keyDown(keyDown(Key.C, CTRL), hierarchy);
        typed(Key.Q);
        expect(calls.filter(call => !call.startsWith("warn"))).toEqual(["tool move", "tool rotate", "tool scale", `copy ${SELECTED}`, "tool hand"]);
    });

    test("a focused panel's own shortcut, Select All outside the Hierarchy, the game view, a text field and an open modal keep their keys", () => {
        const {keys, calls, commands, consoleRows, gameView, search, focus, world} = fixture();
        expect(keys.keyDown(keyDown(Key.C, CTRL), consoleRows)).toBe(false);
        expect(keys.keyDown(keyDown(Key.A, CTRL), consoleRows)).toBe(false);
        expect(commands.entityKeysFocused).toBe(false);
        expect(keys.keyDown(keyDown(Key.Z, CTRL), gameView)).toBe(false);
        expect(keys.keyDown(keyDown(Key.Delete), search)).toBe(false);
        expect(keys.keyDown(keyDown(Key.Z, CTRL), search)).toBe(false);
        focus.trapWithin(world.entityManager.createEntity("modal"));
        expect(keys.keyDown(keyDown(Key.Z, CTRL), NULL_ENTITY)).toBe(false);
        expect(calls).toEqual([]);
    });
});
