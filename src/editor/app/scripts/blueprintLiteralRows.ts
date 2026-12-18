import type {Entity, World} from "@jsengine/engine/core";
import {UiBox, UiOffset, UiScale, UiSize} from "@jsengine/engine/ui";
import {pinLayoutOf} from "../../model/blueprints";
import type {BlueprintCanvasController, BlueprintLiteralTarget} from "../../model/blueprints";
import {nodeBoxOf} from "./blueprintNodeBoxes";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import {nodeFactsOf} from "./blueprintNodeFacts";
import {addPin, paddedRow} from "./blueprintNodeParts";
import {shownNodeOf} from "./blueprintShownNodes";
import {fixedSize} from "./dialogTree";
import type {EditorAppBlueprints} from "./editorAppBlueprints";
import {UiTreeBuilder} from "./uiTreeBuilder";

export interface BlueprintLiteralRow {
    readonly row: Entity;
    readonly widget: Entity;
}

interface PlacedLiteralRow {
    readonly box: BlueprintNodeBox;
    readonly row: number;
    readonly left: number;
    readonly top: number;
}

export type LiteralWidgetFactory = (tree: UiTreeBuilder, row: Entity) => Entity;

function placedRowOf(blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, target: BlueprintLiteralTarget): PlacedLiteralRow | undefined {
    const node = canvas.editor.layout?.byId.get(target.nodeId), placed = pinLayoutOf(node, target.pin, "in");
    if (node === undefined || placed === undefined) return undefined;
    const box = nodeBoxOf(node, blueprints.contentViewOf(canvas.view), blueprints.look.placementStep);
    return {box, row: placed.row, left: box.left, top: box.top + box.header + placed.row * box.row};
}

export function openLiteralRow(world: World, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, target: BlueprintLiteralTarget, layer: Entity, treeName: string, widgetOf: LiteralWidgetFactory): BlueprintLiteralRow | undefined {
    const editor = canvas.editor, layout = editor.layout, document = editor.document, node = layout?.byId.get(target.nodeId);
    const placed = placedRowOf(blueprints, canvas, target);
    if (layout === undefined || document === undefined || node === undefined || placed === undefined) return undefined;
    const look = blueprints.look, {box, row, left, top} = placed;
    const shown = shownNodeOf(node, box, nodeFactsOf(editor, document, layout, blueprints.debug.shownOf(editor))(node.id), look).rows[row];
    const tree = new UiTreeBuilder(world, treeName);
    const entity = tree.add(layer, "row", [Object.assign(new UiOffset(), {x: left, y: top}), fixedSize(box.width, box.row), Object.assign(new UiBox(), {background: look.body}), paddedRow(look.paddingX, look.pinGap)]);
    if (shown?.input !== undefined) addPin(tree, entity, "in", shown.input, look);
    const widget = widgetOf(tree, entity);
    if (shown?.output !== undefined) addPin(tree, entity, "out", shown.output, look);
    tree.finishReplacingChildrenOf(layer);
    return {row: entity, widget};
}

export function placeLiteralLayer(world: World, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, layer: Entity): void {
    const entityManager = world.entityManager, size = blueprints.placement.size, layerScale = blueprints.layerScaleOf(canvas.view);
    const scale = entityManager.getComponent<UiScale>(layer, UiScale)!, layerSize = entityManager.getComponent<UiSize>(layer, UiSize)!;
    if (scale.scale !== layerScale) scale.scale = layerScale;
    if (layerSize.width !== size.width) layerSize.width = size.width;
    if (layerSize.height !== size.height) layerSize.height = size.height;
}

export function placeLiteralRow(world: World, blueprints: EditorAppBlueprints, canvas: BlueprintCanvasController, target: BlueprintLiteralTarget, row: Entity): void {
    const entityManager = world.entityManager, placed = placedRowOf(blueprints, canvas, target);
    if (placed === undefined || !entityManager.exists(row)) return;
    const offset = entityManager.getComponent<UiOffset>(row, UiOffset)!, rowSize = entityManager.getComponent<UiSize>(row, UiSize)!;
    const {box, left, top} = placed;
    if (offset.x !== left) offset.x = left;
    if (offset.y !== top) offset.y = top;
    if (rowSize.width !== box.width) rowSize.width = box.width;
    if (rowSize.height !== box.row) rowSize.height = box.row;
}
