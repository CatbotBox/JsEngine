import {boundsOf} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintGraphLayout, BlueprintGraphName, BlueprintPoint, BlueprintSize} from "../../model/blueprints";
import {snapOriginToCells} from "./blueprintNodeBoxes";
import type {EditorAppBlueprints} from "./editorAppBlueprints";

export interface PlacedBlueprintView {
    readonly graph: BlueprintGraphName;
    readonly origins: ReadonlyMap<BlueprintGraphName, BlueprintPoint>;
}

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
    const placed = blueprints.placed.get(canvas), graph = canvas.editor.graph;
    if (placed?.graph !== graph || placed === undefined) {
        if (!ready) return;
        const origins = new Map(placed?.origins);
        if (placed !== undefined) origins.set(placed.graph, canvas.view.origin);
        const kept = origins.get(graph);
        if (kept === undefined) placeFirstView(canvas, layout);
        else canvas.view.setOrigin(kept);
        blueprints.placed.set(canvas, {graph, origins});
    }
    if (ready) frameRequested(blueprints, canvas, layout, size);
    snapOriginToCells(canvas.view, blueprints.look.placementStep);
}
