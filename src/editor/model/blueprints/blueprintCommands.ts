import type {BlueprintDebugWatch} from "../blueprintDebugWatch";
import type {Command, CommandRegistry} from "../commandRegistry";
import type {BlueprintCanvasController} from "./blueprintCanvasController";
import type {BlueprintEditors} from "./blueprintEditors";
import {showGraphSpec} from "./blueprintGraphCommand";
import type {BlueprintGraphName} from "./blueprintShownGraph";
import {copySelection, deleteSelection, duplicateSelection, hasSelection, selectAll} from "./blueprintSelectionActions";
import {UNZOOMED} from "./blueprintZoom";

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
    readonly frameAll: Command<void>;
    readonly zoomIn: Command<void>;
    readonly zoomOut: Command<void>;
    readonly resetZoom: Command<void>;
    readonly toggleBreakpoint: Command<void>;
    readonly save: Command<void>;
    readonly showGraph: Command<BlueprintGraphName>;
}

export const BLUEPRINT_CATEGORY = "Blueprint";
export const NO_BLUEPRINT_CANVAS_REASON = "Open a blueprint and click its graph first";
export const NO_BLUEPRINT_OPEN_REASON = "No blueprint is open";
export const NOTHING_SELECTED_IN_GRAPH_REASON = "Nothing is selected in the graph";
export const NO_NODES_SELECTED_REASON = "No nodes are selected";
export const NOTHING_COPIED_REASON = "No nodes copied yet";
export const NO_NODES_REASON = "The graph has no nodes";
export const NO_UNSAVED_CHANGES_REASON = "The blueprint has no unsaved changes";
export const ZOOMED_IN_FULLY_REASON = "The graph is zoomed in as far as it goes";
export const ZOOMED_OUT_FULLY_REASON = "The graph is zoomed out as far as it goes";
export const NOT_ZOOMED_REASON = "The graph is not zoomed";
export const ZOOM_IN_SHORTCUT = "Ctrl+=";
export const ZOOM_OUT_SHORTCUT = "Ctrl+-";
export const RESET_ZOOM_SHORTCUT = "Ctrl+0";

const ZOOM_IN_STEPS = 1;
const ZOOM_OUT_STEPS = -1;
const NO_SHORTCUTS: readonly string[] = [];

export function registerBlueprintCommands(registry: CommandRegistry, source: BlueprintCommandSource): BlueprintCommands {
    const canvasProblem = (problem: (canvas: BlueprintCanvasController) => string | undefined) => (): string | undefined => {
        const canvas = source.canvas();
        return canvas === undefined ? NO_BLUEPRINT_CANVAS_REASON : problem(canvas);
    };
    const onCanvas = (id: string, label: string, run: (canvas: BlueprintCanvasController) => void, problem: (canvas: BlueprintCanvasController) => string | undefined = () => undefined, shortcuts = NO_SHORTCUTS): Command<void> =>
        registry.add({id, category: BLUEPRINT_CATEGORY, label, shortcuts, disabledReason: canvasProblem(problem), run: () => {
            const canvas = source.canvas();
            if (canvas !== undefined) run(canvas);
        }});
    const nodesSelected = (canvas: BlueprintCanvasController): string | undefined => canvas.editor.selection.nodes.length === 0 ? NO_NODES_SELECTED_REASON : undefined;
    const hasNodes = (canvas: BlueprintCanvasController): string | undefined => (canvas.editor.document?.nodes.length ?? 0) === 0 ? NO_NODES_REASON : undefined;
    const zoomsBy = (stepCount: number, limitReason: string) => (canvas: BlueprintCanvasController): string | undefined => canvas.zoom.canStep(stepCount) ? undefined : limitReason;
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
        selectAll: onCanvas("blueprint.selectAll", "Select All", canvas => selectAll(canvas.editor), hasNodes),
        frame: onCanvas("blueprint.frame", "Frame", canvas => canvas.frame(), hasNodes),
        frameAll: onCanvas("blueprint.frameAll", "Frame All", canvas => canvas.frameAll(), hasNodes),
        zoomIn: onCanvas("blueprint.zoomIn", "Zoom In", canvas => canvas.zoom.step(ZOOM_IN_STEPS), zoomsBy(ZOOM_IN_STEPS, ZOOMED_IN_FULLY_REASON), [ZOOM_IN_SHORTCUT]),
        zoomOut: onCanvas("blueprint.zoomOut", "Zoom Out", canvas => canvas.zoom.step(ZOOM_OUT_STEPS), zoomsBy(ZOOM_OUT_STEPS, ZOOMED_OUT_FULLY_REASON), [ZOOM_OUT_SHORTCUT]),
        resetZoom: onCanvas("blueprint.resetZoom", "Reset Zoom", canvas => canvas.zoom.reset(), canvas => canvas.zoom.level === UNZOOMED ? NOT_ZOOMED_REASON : undefined, [RESET_ZOOM_SHORTCUT]),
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
        showGraph: registry.addTargeted(showGraphSpec(source, BLUEPRINT_CATEGORY, NO_BLUEPRINT_OPEN_REASON)),
    };
}
