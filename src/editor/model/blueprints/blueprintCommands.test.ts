import {describe, expect, test} from "../../../engine/testing/harness";
import {CommandRegistry} from "../commandRegistry";
import {registerEditCommands} from "../editCommands";
import type {EditorWorkspace} from "../editorWorkspace";
import {WorkspaceCommandScope} from "../workspaceCommandScope";
import {BlueprintCanvasController} from "./blueprintCanvasController";
import {
    NO_BLUEPRINT_CANVAS_REASON,
    NO_BLUEPRINT_OPEN_REASON,
    NO_NODES_SELECTED_REASON,
    NO_UNSAVED_CHANGES_REASON,
    NOTHING_COPIED_REASON,
    registerBlueprintCommands,
} from "./blueprintCommands";
import {BlueprintEditors} from "./blueprintEditors";
import {nodeSelection} from "./blueprintSelection";
import {GRAPH_PATH} from "./blueprintTestGraph";
import {blueprintFixture} from "./blueprintTestHarness";
import {BlueprintView} from "./blueprintView";

const NO_HOOK = {plannedReason: "not here"};
const BLUEPRINT_COMMAND_IDS = ["blueprint.addNode", "blueprint.delete", "blueprint.duplicate", "blueprint.copy", "blueprint.paste", "blueprint.selectAll", "blueprint.frame", "blueprint.save"];

async function commandFixture() {
    const fixture = await blueprintFixture();
    const registry = new CommandRegistry();
    registerEditCommands(new WorkspaceCommandScope(registry, () => undefined as EditorWorkspace | undefined), {
        showHistory: NO_HOOK, frameSelection: NO_HOOK, openPreferences: NO_HOOK, beginRename: () => undefined, textSelected: () => false, entityKeysFocused: () => false,
    });
    const editors = new BlueprintEditors(fixture.host);
    let canvas: BlueprintCanvasController | undefined;
    let palettes = 0;
    const commands = registerBlueprintCommands(registry, {editors: () => editors, canvas: () => canvas});
    const focus = async (): Promise<BlueprintCanvasController> => {
        const editor = await editors.open(GRAPH_PATH);
        canvas = new BlueprintCanvasController(editor, new BlueprintView({x: 1, y: 1}), {reach: {pin: 6, wire: 4}, clickSlop: 3, viewSize: () => ({width: 800, height: 600}), openPalette: () => palettes++});
        return canvas;
    };
    return {...fixture, registry, editors, commands, focus, palettes: () => palettes};
}

describe("blueprint commands", () => {
    test("they register beside the edit commands without a shortcut, so the app routes keys to them while a graph has focus", async () => {
        const {registry} = await commandFixture();
        expect(BLUEPRINT_COMMAND_IDS.map(id => registry.get(id)?.shortcuts.length)).toEqual(BLUEPRINT_COMMAND_IDS.map(() => 0));
    });

    test("without a focused graph they explain why they are off, and Save needs an open blueprint with changes", async () => {
        const {registry, focus} = await commandFixture();
        expect([registry.get("blueprint.delete")!.stateAlone().reason, registry.get("blueprint.save")!.stateAlone().reason]).toEqual([NO_BLUEPRINT_CANVAS_REASON, NO_BLUEPRINT_OPEN_REASON]);
        await focus();
        expect([registry.get("blueprint.copy")!.stateAlone().reason, registry.get("blueprint.paste")!.stateAlone().reason, registry.get("blueprint.save")!.stateAlone().reason])
            .toEqual([NO_NODES_SELECTED_REASON, NOTHING_COPIED_REASON, NO_UNSAVED_CHANGES_REASON]);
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
