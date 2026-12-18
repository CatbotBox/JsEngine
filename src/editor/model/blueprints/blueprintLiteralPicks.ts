import type {BlueprintPaletteEntry, BlueprintReportPin} from "../../project/blueprintReportApi";
import {NO_REFERENCE_LABEL} from "../referenceChoices";
import {setLiteral} from "./blueprintGraphActions";
import type {BlueprintGraphEditing} from "./blueprintGraphEditing";
import {NODE_HEADER_HEIGHT, PIN_ROW_HEIGHT, pinLayoutOf} from "./blueprintLayout";
import {withConnection} from "./blueprintLinkEdits";
import type {BlueprintLiteralTarget} from "./blueprintLiteralEdits";
import {isEntityPinType} from "./blueprintLiteralShown";
import {withAddedNodes} from "./blueprintNodeEdits";
import {nodeWidthOf} from "./blueprintNodeWidths";

export type BlueprintLiteralPickKind = "none" | "path" | "self";

export interface BlueprintLiteralPick {
    readonly kind: BlueprintLiteralPickKind;
    readonly label: string;
    readonly path?: string;
}

export const SELF_PICK_LABEL = "Self";
export const LINK_SELF_LABEL = "Link Self";
export const NO_PICK: BlueprintLiteralPick = {kind: "none", label: NO_REFERENCE_LABEL};
export const SELF_PICK: BlueprintLiteralPick = {kind: "self", label: SELF_PICK_LABEL};

export const SELF_NODE_TYPE = "entity.self";
const SELF_OUTPUT: BlueprintReportPin = {name: "entity", direction: "out", type: "entity"};
const SELF_NODE_GAP = 40;
const ROW_MIDDLE = 0.5;

export function entityPicksOf(palette: readonly BlueprintPaletteEntry[]): readonly BlueprintLiteralPick[] {
    return palette.some(entry => entry.type === SELF_NODE_TYPE) ? [NO_PICK, SELF_PICK] : [NO_PICK];
}

export function assetPicksOf(assetPaths: readonly string[]): readonly BlueprintLiteralPick[] {
    return [NO_PICK, ...assetPaths.map((path): BlueprintLiteralPick => ({kind: "path", label: path, path}))];
}

export function linkSelf(editor: BlueprintGraphEditing, target: BlueprintLiteralTarget): boolean {
    const placed = pinLayoutOf(editor.layout?.byId.get(target.nodeId), target.pin, "in");
    if (placed === undefined || !isEntityPinType(placed.pin.type)) return false;
    const width = nodeWidthOf(SELF_PICK_LABEL, [SELF_OUTPUT], editor.textMeasure);
    const at: readonly [number, number] = [placed.anchor.x - width - SELF_NODE_GAP, placed.anchor.y - NODE_HEADER_HEIGHT - ROW_MIDDLE * PIN_ROW_HEIGHT];
    return editor.apply(LINK_SELF_LABEL, state => {
        const added = withAddedNodes(state, [{type: SELF_NODE_TYPE, at, values: {}}]);
        return withConnection(added.state, {from: {nodeId: added.ids[0], pin: SELF_OUTPUT.name}, to: target, kind: "data"});
    });
}

export function commitLiteralPick(editor: BlueprintGraphEditing, target: BlueprintLiteralTarget, pick: BlueprintLiteralPick): boolean {
    if (pick.kind === "self") return linkSelf(editor, target);
    return setLiteral(editor, target.nodeId, target.pin, pick.kind === "path" ? pick.path : undefined);
}
