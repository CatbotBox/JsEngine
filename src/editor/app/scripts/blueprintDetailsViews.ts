import type {Entity} from "@jsengine/engine/core";
import type {BlueprintCanvasController} from "../../model/blueprints";
import {detailsText} from "./blueprintDetailsBuild";
import type {BlueprintDetailsBuild} from "./blueprintDetailsBuild";
import {buildGraphDetails, graphDetailsKey} from "./blueprintGraphDetails";
import {buildNodeDetails, nodeDetailsKey, nodeProblemTexts} from "./blueprintNodeDetails";

export interface BlueprintDetailsView {
    readonly key: string;

    build(build: BlueprintDetailsBuild, root: Entity): Entity[];
}

export const BLUEPRINT_LOADING_TEXT = "Opening the blueprint";
export const BLUEPRINT_LINK_DETAILS_TEXT = "A link is selected; Delete removes it";

const KEY_SEPARATOR = "|";

function messageView(key: string, text: string): BlueprintDetailsView {
    return {key, build: (build, root) => [detailsText(build, root, "message", text, build.look.note)]};
}

export function detailsViewOf(canvas: BlueprintCanvasController): BlueprintDetailsView {
    const editor = canvas.editor, document = editor.document, layout = editor.layout, selection = editor.selection;
    const prefix = editor.path + KEY_SEPARATOR;
    if (document === undefined || layout === undefined) return messageView(prefix + editor.problem, editor.problem ?? BLUEPRINT_LOADING_TEXT);
    if (selection.link !== undefined) return messageView(prefix + selection.link.join(KEY_SEPARATOR), BLUEPRINT_LINK_DETAILS_TEXT);
    if (selection.nodes.length > 1) return messageView(prefix + selection.nodes.length, `${selection.nodes.length} nodes are selected`);
    const node = selection.nodes.length === 1 ? layout.byId.get(selection.nodes[0]) : undefined;
    const stored = node === undefined ? undefined : document.nodes.find(candidate => candidate.id === node.id);
    if (node === undefined || stored === undefined) return {key: prefix + graphDetailsKey(document), build: (build, root) => buildGraphDetails(build, root, document)};
    const linkedInputs = new Set(document.links.map(link => link[1])), problems = nodeProblemTexts(editor.report, node.id);
    return {key: prefix + nodeDetailsKey(node, stored, linkedInputs, problems), build: (build, root) => buildNodeDetails(build, root, node, stored, linkedInputs, problems)};
}
