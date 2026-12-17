import type {BlueprintDebugWatch} from "../blueprintDebugWatch";
import type {Command, CommandRegistry} from "../commandRegistry";
import type {BlueprintCanvasController} from "./blueprintCanvasController";
import type {BlueprintEditors} from "./blueprintEditors";
import {copySelection, deleteSelection, duplicateSelection, hasSelection, selectAll} from "./blueprintSelectionActions";

export interface BlueprintCommandSource {
    editors(): BlueprintEditors | undefined;

    canvas(): BlueprintCanvasController | undefined;

    debugWatch(): BlueprintDebugWatch;
}

export interface BlueprintCommands {
    readonly addNode: Command<void>;
    readonly remove: Command<void>;
    readonly duplicate: Command<void>;
    readonly copy: Command<void>;
    readonly paste: Command<void>;
    readonly selectAll: Command<void>;
    readonly frame: Command<void>;
    readonly toggleBreakpoint: Command<void>;
    readonly save: Command<void>;
}

export const BLUEPRINT_CATEGORY = "Blueprint";
export const NO_BLUEPRINT_CANVAS_REASON = "Open a blueprint and click its graph first";
export const NO_BLUEPRINT_OPEN_REASON = "No blueprint is open";
export const NOTHING_SELECTED_IN_GRAPH_REASON = "Nothing is selected in the graph";
export const NO_NODES_SELECTED_REASON = "No nodes are selected";
export const NOTHING_COPIED_REASON = "No nodes copied yet";
export const NO_NODES_REASON = "The graph has no nodes";
export const NO_UNSAVED_CHANGES_REASON = "The blueprint has no unsaved changes";

export function registerBlueprintCommands(registry: CommandRegistry, source: BlueprintCommandSource): BlueprintCommands {
    const canvasProblem = (problem: (canvas: BlueprintCanvasController) => string | undefined) => (): string | undefined => {
        const canvas = source.canvas();
        return canvas === undefined ? NO_BLUEPRINT_CANVAS_REASON : problem(canvas);
    };
    const onCanvas = (id: string, label: string, run: (canvas: BlueprintCanvasController) => void, problem: (canvas: BlueprintCanvasController) => string | undefined = () => undefined): Command<void> =>
        registry.add({id, category: BLUEPRINT_CATEGORY, label, disabledReason: canvasProblem(problem), run: () => {
            const canvas = source.canvas();
            if (canvas !== undefined) run(canvas);
        }});
    const nodesSelected = (canvas: BlueprintCanvasController): string | undefined => canvas.editor.selection.nodes.length === 0 ? NO_NODES_SELECTED_REASON : undefined;
    return {
        addNode: onCanvas("blueprint.addNode", "Add Node…", canvas => canvas.openPalette()),
        remove: onCanvas("blueprint.delete", "Delete", canvas => void deleteSelection(canvas.editor), canvas => hasSelection(canvas.editor) ? undefined : NOTHING_SELECTED_IN_GRAPH_REASON),
        duplicate: onCanvas("blueprint.duplicate", "Duplicate", canvas => void duplicateSelection(canvas.editor), nodesSelected),
        copy: onCanvas("blueprint.copy", "Copy", canvas => {
            const editors = source.editors();
            if (editors !== undefined) editors.clipboard = copySelection(canvas.editor) ?? editors.clipboard;
        }, nodesSelected),
        paste: onCanvas("blueprint.paste", "Paste", canvas => {
            const text = source.editors()?.clipboard;
            if (text !== undefined) canvas.paste(text);
        }, () => source.editors()?.clipboard === undefined ? NOTHING_COPIED_REASON : undefined),
        selectAll: onCanvas("blueprint.selectAll", "Select All", canvas => selectAll(canvas.editor), canvas => (canvas.editor.document?.nodes.length ?? 0) === 0 ? NO_NODES_REASON : undefined),
        frame: onCanvas("blueprint.frame", "Frame", canvas => canvas.frame(), canvas => (canvas.editor.document?.nodes.length ?? 0) === 0 ? NO_NODES_REASON : undefined),
        toggleBreakpoint: onCanvas("blueprint.toggleBreakpoint", "Toggle Breakpoint", canvas => void source.debugWatch().toggleBreakpoints(canvas.editor.path, canvas.editor.selection.nodes), nodesSelected),
        save: registry.add({
            id: "blueprint.save",
            category: BLUEPRINT_CATEGORY,
            label: "Save Blueprint",
            disabledReason: () => {
                const editor = source.editors()?.active;
                if (editor === undefined) return NO_BLUEPRINT_OPEN_REASON;
                return editor.dirty ? undefined : NO_UNSAVED_CHANGES_REASON;
            },
            run: () => void source.editors()?.active?.save(),
        }),
    };
}
