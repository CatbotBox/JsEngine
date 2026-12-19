import type {Entity} from "@jsengine/engine/core";
import type {BlueprintDebugWatch} from "../../model/blueprintDebugWatch";
import {EVENT_GRAPH} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintFunction} from "../../model/blueprints";
import {buildBreakpointButton, buildTraceTarget} from "./blueprintDebugDetails";
import {detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildFunctionDetails, functionDetailsKey} from "./blueprintFunctionDetails";
import {buildGraphDetails, graphDetailsKey} from "./blueprintGraphDetails";
import {buildInteropDetails} from "./blueprintInteropDetails";
import {buildNodeDetails, nodeDetailsKey, shownNodeProblemsOf} from "./blueprintNodeDetails";

export interface BlueprintDetailsView {
    readonly key: string;

    build(build: BlueprintDetailsBuild, root: Entity): Entity[];
}

export const BLUEPRINT_LOADING_TEXT = "Opening the blueprint";
export const BLUEPRINT_LINK_DETAILS_TEXT = "A link is selected; Delete removes it";

const KEY_SEPARATOR = "|";
const NO_FUNCTION_KEY = "";
const NO_FUNCTION_INDEX = -1;
const NO_FUNCTIONS: readonly BlueprintFunction[] = [];

function messageView(key: string, text: string): BlueprintDetailsView {
    return {key, build: (build, root) => [detailsText(build, root, "message", text, build.look.note)]};
}

export function detailsViewOf(canvas: BlueprintCanvasController, watch: BlueprintDebugWatch): BlueprintDetailsView {
    const editor = canvas.editor, document = editor.document, layout = editor.layout, selection = editor.selection;
    const prefix = editor.path + KEY_SEPARATOR;
    if (document === undefined || layout === undefined) return messageView(prefix + editor.problem, editor.problem ?? BLUEPRINT_LOADING_TEXT);
    if (selection.link !== undefined) return messageView(prefix + selection.link.join(KEY_SEPARATOR), BLUEPRINT_LINK_DETAILS_TEXT);
    if (selection.nodes.length > 1) return messageView(prefix + selection.nodes.length, `${selection.nodes.length} nodes are selected`);
    const node = selection.nodes.length === 1 ? layout.byId.get(selection.nodes[0]) : undefined;
    const stored = node === undefined ? undefined : document.nodes.find(candidate => candidate.id === node.id);
    if (node === undefined || stored === undefined) {
        const graph = editor.graph, functions = editor.fileDocument?.functions ?? NO_FUNCTIONS;
        const index = graph === EVENT_GRAPH ? NO_FUNCTION_INDEX : functions.findIndex(each => each.name === graph), shown: BlueprintFunction | undefined = functions[index];
        const key = prefix + (shown === undefined ? NO_FUNCTION_KEY : functionDetailsKey(index, shown)) + KEY_SEPARATOR + graphDetailsKey(document);
        return {key, build: (build, root) => [...(shown === undefined ? [] : buildFunctionDetails(build, root, index, shown)), ...buildGraphDetails(build, root, document), ...buildTraceTarget(build, root, watch)]};
    }
    const linkedInputs = new Set(document.links.map(link => link[1])), problems = shownNodeProblemsOf(editor.report, node.id);
    const key = prefix + nodeDetailsKey(node, stored, linkedInputs, problems) + KEY_SEPARATOR + watch.hasBreakpoint(editor.path, node.id);
    return {key, build: (build, root) => [...buildNodeDetails(build, root, node, stored, linkedInputs, problems), ...buildInteropDetails(build, root, stored), buildBreakpointButton(build, root, watch, node.id)]};
}
