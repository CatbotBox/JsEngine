import {describe, expect, test} from "../../../engine/testing/harness";
import {BlueprintDebugSession} from "../blueprintDebugSession";
import {BlueprintDebugWatch} from "../blueprintDebugWatch";
import {CommandRegistry} from "../commandRegistry";
import {registerEditCommands} from "../editCommands";
import type {EditorWorkspace} from "../editorWorkspace";
import {FakeProjectWorldSession} from "../fakeProjectWorldSession";
import {WorkspaceCommandScope} from "../workspaceCommandScope";
import {BlueprintCanvasController} from "./blueprintCanvasController";
import {
    NO_BLUEPRINT_CANVAS_REASON,
    NO_BLUEPRINT_OPEN_REASON,
    NO_NODES_SELECTED_REASON,
    NO_UNSAVED_CHANGES_REASON,
    NOT_ZOOMED_REASON,
    NOTHING_COPIED_REASON,
    registerBlueprintCommands,
    RESET_ZOOM_SHORTCUT,
    ZOOM_IN_SHORTCUT,
    ZOOM_OUT_SHORTCUT,
    ZOOMED_IN_FULLY_REASON,
    ZOOMED_OUT_FULLY_REASON,
} from "./blueprintCommands";
import {BlueprintEditors} from "./blueprintEditors";
import {nodeSelection} from "./blueprintSelection";
import {GRAPH_PATH} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";
import {BlueprintView} from "./blueprintView";
import {evenZoom, UNZOOMED} from "./blueprintZoom";

const NO_HOOK = {plannedReason: "not here"};
const BLUEPRINT_COMMAND_IDS = ["blueprint.addNode", "blueprint.delete", "blueprint.duplicate", "blueprint.copy", "blueprint.paste", "blueprint.selectAll", "blueprint.frame", "blueprint.frameAll", "blueprint.toggleBreakpoint", "blueprint.save"];
const ZOOM_COMMAND_IDS = ["blueprint.zoomIn", "blueprint.zoomOut", "blueprint.resetZoom"];
const ZOOM_STEPS = [0.5, UNZOOMED, 2];
const VIEW_SIZE = {width: 800, height: 600};
const PROJECT_WORLD_BACKEND = "pixels";

async function commandFixture() {
    const fixture = await blueprintFixture();
    const registry = new CommandRegistry();
    registerEditCommands(new WorkspaceCommandScope(registry, () => undefined as EditorWorkspace | undefined), {
        showHistory: NO_HOOK, frameSelection: NO_HOOK, openPreferences: NO_HOOK, beginRename: () => undefined, textSelected: () => false, entityKeysFocused: () => false,
    });
    const editors = new BlueprintEditors(fixture.host);
    let canvas: BlueprintCanvasController | undefined;
    let palettes = 0;
    const watch = new BlueprintDebugWatch(new BlueprintDebugSession(new FakeProjectWorldSession(PROJECT_WORLD_BACKEND), () => undefined));
    const commands = registerBlueprintCommands(registry, {editors: () => editors, canvas: () => canvas, debugWatch: () => watch});
    const focus = async (): Promise<BlueprintCanvasController> => {
        const editor = await editors.open(GRAPH_PATH);
        canvas = new BlueprintCanvasController(editor, new BlueprintView({x: 1, y: 1}), {
            reach: {pin: 6, wire: 4}, clickSlop: 3, zoomSteps: ZOOM_STEPS, shownZoom: evenZoom, viewSize: () => VIEW_SIZE, nowMs: () => 0, openPalette: () => palettes++,
        });
        return canvas;
    };
    return {...fixture, registry, editors, commands, focus, watch, palettes: () => palettes};
}

describe("blueprint commands", () => {
    test("all but the zoom commands register beside the edit commands without a shortcut, so the app routes keys to them while a graph has focus", async () => {
        const {registry} = await commandFixture();
        expect(BLUEPRINT_COMMAND_IDS.map(id => registry.get(id)?.shortcuts.length)).toEqual(BLUEPRINT_COMMAND_IDS.map(() => 0));
    });

    test("Zoom In, Zoom Out and Reset Zoom carry Ctrl+=, Ctrl+- and Ctrl+0, step through the zoom levels about the view's middle and say when they cannot", async () => {
        const {registry, focus} = await commandFixture();
        expect(ZOOM_COMMAND_IDS.map(id => [registry.get(id)!.stateAlone().enabled, registry.get(id)!.stateAlone().reason])).toEqual(ZOOM_COMMAND_IDS.map(() => [false, NO_BLUEPRINT_CANVAS_REASON]));
        expect(ZOOM_COMMAND_IDS.map(id => registry.get(id)!.stateAlone().shortcutText)).toEqual([ZOOM_IN_SHORTCUT, ZOOM_OUT_SHORTCUT, RESET_ZOOM_SHORTCUT]);
        const canvas = await focus();
        const middle = canvas.view.toGraph({x: VIEW_SIZE.width / 2, y: VIEW_SIZE.height / 2});
        const run = (id: string): boolean => registry.get(id)!.runAlone();
        expect(registry.get("blueprint.resetZoom")!.stateAlone().reason).toBe(NOT_ZOOMED_REASON);
        expect([run("blueprint.zoomIn"), canvas.view.zoom, registry.get("blueprint.zoomIn")!.stateAlone().reason]).toEqual([true, 2, ZOOMED_IN_FULLY_REASON]);
        expect(canvas.view.toGraph({x: VIEW_SIZE.width / 2, y: VIEW_SIZE.height / 2})).toEqual(middle);
        expect([run("blueprint.zoomOut"), run("blueprint.zoomOut"), canvas.view.zoom, registry.get("blueprint.zoomOut")!.stateAlone().reason]).toEqual([true, true, 0.5, ZOOMED_OUT_FULLY_REASON]);
        expect([run("blueprint.resetZoom"), canvas.view.zoom, canvas.view.scale]).toEqual([true, UNZOOMED, {x: 1, y: 1}]);
    });

    test("without a focused graph they explain why they are off, and Save needs an open blueprint with changes", async () => {
        const {registry, focus} = await commandFixture();
        expect([registry.get("blueprint.delete")!.stateAlone().reason, registry.get("blueprint.save")!.stateAlone().reason]).toEqual([NO_BLUEPRINT_CANVAS_REASON, NO_BLUEPRINT_OPEN_REASON]);
        await focus();
        expect([registry.get("blueprint.copy")!.stateAlone().reason, registry.get("blueprint.paste")!.stateAlone().reason, registry.get("blueprint.save")!.stateAlone().reason])
            .toEqual([NO_NODES_SELECTED_REASON, NOTHING_COPIED_REASON, NO_UNSAVED_CHANGES_REASON]);
        expect(registry.get("blueprint.toggleBreakpoint")!.stateAlone().reason).toBe(NO_NODES_SELECTED_REASON);
    });

    test("Toggle Breakpoint puts a breakpoint on the selected nodes of the focused graph for this editor session, and takes them off again", async () => {
        const {registry, focus, watch} = await commandFixture();
        const canvas = await focus();
        canvas.editor.select(nodeSelection(["add", "print"]));
        expect(registry.get("blueprint.toggleBreakpoint")!.runAlone()).toBe(true);
        expect(watch.breakpointsOf(GRAPH_PATH)).toEqual(["add", "print"]);
        registry.get("blueprint.toggleBreakpoint")!.runAlone();
        expect(watch.breakpointsOf(GRAPH_PATH)).toEqual([]);
    });

    test("they act on the focused graph: copy, paste, duplicate, delete, select all, add node, frame and save", async () => {
        const {registry, editors, files, focus, palettes} = await commandFixture();
        const canvas = await focus();
        const editor = canvas.editor;
        editor.select(nodeSelection(["add"]));
        const run = (id: string): boolean => registry.get(id)!.runAlone();
        expect([run("blueprint.copy"), editors.clipboard?.includes("math.add"), run("blueprint.paste"), editor.selection.nodes]).toEqual([true, true, true, ["add1"]]);
        expect([run("blueprint.duplicate"), editor.selection.nodes, run("blueprint.delete"), editor.document?.nodes.length]).toEqual([true, ["add2"], true, 5]);
        expect([run("blueprint.selectAll"), editor.selection.nodes.length, run("blueprint.addNode"), palettes(), run("blueprint.frame")]).toEqual([true, 5, true, 1, true]);
        expect(run("blueprint.save")).toBe(true);
        await editors.whenSettled();
        expect([editor.dirty, files.text(GRAPH_PATH)]).toEqual([false, editor.text]);
    });
});
