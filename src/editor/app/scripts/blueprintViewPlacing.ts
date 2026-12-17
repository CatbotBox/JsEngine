import {boundsOf} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintGraphLayout, BlueprintSize} from "../../model/blueprints";
import {snapOriginToCells} from "./blueprintNodeBoxes";
import type {EditorAppBlueprints} from "./editorAppBlueprints";

const FIRST_VIEW_MARGIN_UNITS = 2;
const EMPTY_GRAPH_CORNER = 0;
const NO_WIDTH = 0;

function placeFirstView(canvas: BlueprintCanvasController, layout: BlueprintGraphLayout): void {
    const bounds = boundsOf(layout.nodes.map(node => node.rect));
    const scale = canvas.view.scale;
    canvas.view.setOrigin({x: (bounds?.x ?? EMPTY_GRAPH_CORNER) - FIRST_VIEW_MARGIN_UNITS / scale.x, y: (bounds?.y ?? EMPTY_GRAPH_CORNER) - FIRST_VIEW_MARGIN_UNITS / scale.y});
}

function frameRequested(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, layout: BlueprintGraphLayout, size: BlueprintSize): void {
    const framing = blueprints.framing;
    if (framing?.editor !== canvas.editor) return;
    blueprints.framing = undefined;
    canvas.view.frame(framing.nodeIds.flatMap(nodeId => layout.byId.get(nodeId)?.rect ?? []), size);
}

export function placeBlueprintView(blueprints: EditorAppBlueprints): void {
    const canvas = blueprints.canvas();
    if (canvas === undefined) return;
    const layout = canvas.editor.layout, size = blueprints.placement.size;
    const ready = layout !== undefined && size.width > NO_WIDTH;
    if (!blueprints.placed.has(canvas)) {
        if (!ready) return;
        placeFirstView(canvas, layout);
        blueprints.placed.add(canvas);
    }
    if (ready) frameRequested(blueprints, canvas, layout, size);
    snapOriginToCells(canvas.view, blueprints.look.placementStep);
}
