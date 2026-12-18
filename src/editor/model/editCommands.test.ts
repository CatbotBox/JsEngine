import {describe, expect, test} from "../../engine/testing/harness";
import type {Entity} from "../../engine/core";
import {CommandRegistry, keyChordOf} from "./commandRegistry";
import {registerEditCommands} from "./editCommands";
import type {EditCommandHooks} from "./editCommands";
import type {EditorWorkspace} from "./editorWorkspace";
import type {ProjectFileOperations} from "./fileUndo";
import {EntityRefs, UndoStack} from "./undoStack";
import type {EditorRequester, UndoCommand} from "./undoStack";
import {NOTHING_SELECTED_REASON, WAITING_REASON, WorkspaceCommandScope} from "./workspaceCommandScope";

const SELECTED = 5 as Entity;
const NO_HISTORY_REASON = "no History panel here";
const NO_SCENE_VIEW_REASON = "no Scene view here";
const NO_PREFERENCES_REASON = "no Preferences here";
const PLANNED_HOOKS = true;
const RUN_HOOKS = false;
const OUTSIDE_TEXT = {inTextEntry: false, textEdited: false};
const FOCUSED_STEP_LABEL = "Move Nodes";

interface Fixture {
    readonly registry: CommandRegistry;
    readonly calls: string[];
    readonly hooks: EditCommandHooks;
    selection: readonly Entity[];
    mounted: boolean;
}

function fixture(planned: boolean): Fixture {
    const calls: string[] = [];
    const registry = new CommandRegistry();
    const hook = (name: string, reason: string) => planned ? {plannedReason: reason} : {run: () => calls.push(name)};
    const hooks: EditCommandHooks = {
        showHistory: hook("history", NO_HISTORY_REASON),
        frameSelection: hook("frame", NO_SCENE_VIEW_REASON),
        openPreferences: hook("preferences", NO_PREFERENCES_REASON),
        beginRename: entity => calls.push(`rename ${entity}`),
        textSelected: () => false,
        entityKeysFocused: () => true,
    };
    const state: Fixture = {registry, calls, hooks, selection: [], mounted: true};
    const workspace = {
        closed: false,
        recording: true,
        sceneViewShown: true,
        entities: [],
        get selection() { return state.selection; },
        get primary() { return state.selection[state.selection.length - 1]; },
        undo: {undoLabel: undefined, redoLabel: undefined, canUndo: false, canRedo: false},
    } as unknown as EditorWorkspace;
    registerEditCommands(new WorkspaceCommandScope(registry, () => state.mounted ? workspace : undefined), hooks);
    return state;
}

describe("edit commands shared by the DOM editor and the editor app", () => {
    test("hooks the host lacks become planned commands that keep their shortcut and explain themselves", () => {
        const {registry, calls} = fixture(PLANNED_HOOKS);
        const frame = registry.get("edit.frameSelected")!;
        expect(registry.commandFor(keyChordOf({key: "f", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false}))).toBe(frame);
        expect([frame.planned, frame.stateAlone().reason, frame.runAlone()]).toEqual([true, NO_SCENE_VIEW_REASON, false]);
        expect(registry.get("edit.undoHistory")!.stateAlone().reason).toBe(NO_HISTORY_REASON);
        expect(registry.get("edit.preferences")!.stateAlone().reason).toBe(NO_PREFERENCES_REASON);
        expect(calls).toEqual([]);
    });

    test("hooks the host has run, and Rename starts on the primary selection through the host's rename hook", () => {
        const editor = fixture(RUN_HOOKS);
        expect(editor.registry.get("edit.rename")!.stateAlone().reason).toBe(NOTHING_SELECTED_REASON);
        editor.selection = [SELECTED];
        const resolution = editor.registry.resolveKey(keyChordOf({key: "F2", ctrlKey: false, metaKey: false, shiftKey: false, altKey: false}), OUTSIDE_TEXT);
        expect(resolution.kind === "bound" && resolution.command.runAlone()).toBe(true);
        editor.registry.get("edit.undoHistory")!.runAlone();
        editor.registry.get("edit.preferences")!.runAlone();
        expect(editor.calls).toEqual([`rename ${SELECTED}`, "history", "preferences"]);
    });

    test("a focused undo stack takes Undo and Redo over, naming and stepping its own history, and unfocused they wait for the workspace again", async () => {
        const registry = new CommandRegistry(), steps: string[] = [];
        const stack = new UndoStack({client: {} as EditorRequester, refs: new EntityRefs(), files: {} as ProjectFileOperations});
        const step: UndoCommand = {label: FOCUSED_STEP_LABEL, undo: async () => void steps.push("undo"), redo: async () => void steps.push("redo")};
        let focused: UndoStack | undefined = stack;
        registerEditCommands(new WorkspaceCommandScope(registry, () => undefined), {...fixture(RUN_HOOKS).hooks, focusedUndo: () => focused});
        stack.push(step);
        const undo = registry.get("edit.undo")!, redo = registry.get("edit.redo")!;
        expect([undo.stateAlone().label, undo.stateAlone().enabled, redo.stateAlone().reason]).toEqual([`Undo ${FOCUSED_STEP_LABEL}`, true, "Nothing to redo"]);
        expect(undo.runAlone()).toBe(true);
        await new Promise(resolve => setTimeout(resolve, 0));
        expect([steps, redo.stateAlone().label, undo.stateAlone().enabled]).toEqual([["undo"], `Redo ${FOCUSED_STEP_LABEL}`, false]);
        focused = undefined;
        expect([undo.stateAlone().reason, redo.stateAlone().label]).toEqual([WAITING_REASON, "Redo"]);
    });

    test("before a workspace exists every edit command waits for the game", () => {
        const editor = fixture(RUN_HOOKS);
        editor.mounted = false;
        const ids = ["edit.undo", "edit.cut", "edit.paste", "edit.rename", "edit.selectAll"];
        expect(ids.map(id => editor.registry.get(id)!.stateAlone().reason)).toEqual(ids.map(() => WAITING_REASON));
    });
});
