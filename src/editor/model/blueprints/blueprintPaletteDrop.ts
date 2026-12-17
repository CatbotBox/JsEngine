import type {BlueprintPaletteEntry} from "../../project/blueprintReportApi";
import {addNodes, connect} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import type {BlueprintPoint} from "./blueprintGeometry";
import {linksOf, nodeIdsOf} from "./blueprintGraphJson";
import {nodeWidthOf} from "./blueprintNodeWidths";
import {firstConnection} from "./blueprintPalette";
import type {BlueprintPinTarget} from "./blueprintPinRules";

const DROP_COALESCE_PREFIX = "blueprint.paletteDrop:";

let nextDrop = 1;

function nodeCornerFor(editor: BlueprintGraphEditing, entry: BlueprintPaletteEntry, at: BlueprintPoint, targetOrUndefined: BlueprintPinTarget | undefined): BlueprintPoint {
    return targetOrUndefined?.pin.direction === "in" ? {x: at.x - nodeWidthOf(entry.title, entry.pins, editor.textMeasure), y: at.y} : at;
}

export function addPaletteNode(editor: BlueprintGraphEditing, entry: BlueprintPaletteEntry, at: BlueprintPoint, targetOrUndefined: BlueprintPinTarget | undefined): string | undefined {
    const key = `${DROP_COALESCE_PREFIX}${nextDrop++}`;
    const corner = nodeCornerFor(editor, entry, at, targetOrUndefined);
    const [id] = addNodes(editor, [{type: entry.type, at: [corner.x, corner.y], values: entry.values}], `Add ${entry.title}`, key);
    if (id === undefined || targetOrUndefined === undefined) {
        editor.endGesture(key);
        return id;
    }
    editor.afterNextReport(report => {
        const state = editor.state;
        const pins = report.nodes.find(node => node.id === id)?.pins;
        if (state !== undefined && pins !== undefined && nodeIdsOf(state).has(id)) {
            const connection = firstConnection(pins, id, targetOrUndefined, linksOf(state));
            if (connection !== undefined) connect(editor, connection, key);
        }
        editor.endGesture(key);
    });
    return id;
}
