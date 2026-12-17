import type {Component, Entity} from "@jsengine/engine/core";
import {UiBox, UiLayout, UiOffset, UiTooltip} from "@jsengine/engine/ui";
import type {UiTextAlign, UiTextOverflow} from "@jsengine/engine/ui";
import {boxPaintOf} from "@jsengine/engine/ui/boxPaint";
import type {BlueprintReportPinDirection} from "../../model/blueprints";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import type {ShownNode, ShownPin} from "./blueprintShownNodes";
import {fillWidth, fixedSize, textOf} from "./dialogTree";
import type {UiTreeBuilder} from "./uiTreeBuilder";

const ELLIPSIS: UiTextOverflow = "ellipsis";
const AT_END: UiTextAlign = "end";
const NO_GAP = 0;
const VALUE_GAP_COLUMNS = 1;

function paddedRow(paddingX: number, gap: number): UiLayout {
    return Object.assign(new UiLayout(), {direction: "row", align: "center", gap, paddingLeft: paddingX, paddingRight: paddingX});
}

export function nodeRootParts(shown: ShownNode, box: BlueprintNodeBox, look: EditorAppBlueprintLook): Component[] {
    const parts: Component[] = [
        Object.assign(new UiOffset(), {x: box.left, y: box.top}),
        fixedSize(shown.width, shown.height),
        Object.assign(new UiBox(), {background: look.body}),
        Object.assign(new UiLayout(), {direction: "column", clip: true}),
        Object.assign(new UiTooltip(), {text: shown.tooltip}),
    ];
    if (look.bodyOutlineOrNone !== undefined) parts.push(boxPaintOf({hairlineEdges: "all", hairlineColor: look.bodyOutlineOrNone}));
    return parts;
}

function addPin(tree: UiTreeBuilder, row: Entity, side: BlueprintReportPinDirection, pin: ShownPin, look: EditorAppBlueprintLook): void {
    const name = textOf(pin.name, look.text);
    if (side === "in" && pin.glyph !== undefined) tree.add(row, "inGlyph", [textOf(pin.glyph, pin.color)]);
    tree.add(row, `${side}Name`, [name]);
    if (side === "out" && pin.glyph !== undefined) tree.add(row, "outGlyph", [textOf(pin.glyph, pin.color)]);
}

export function addNodeParts(tree: UiTreeBuilder, root: Entity, shown: ShownNode, look: EditorAppBlueprintLook): void {
    const header = tree.add(root, "header", [fixedSize(shown.width, shown.headerHeight), Object.assign(new UiBox(), {background: shown.header}), paddedRow(look.paddingX, NO_GAP)]);
    if (shown.breakpointGlyph !== undefined) tree.add(header, "breakpoint", [textOf(shown.breakpointGlyph, look.debug.breakpoint)]);
    tree.add(header, "title", [Object.assign(textOf(shown.title, look.headerText), {overflow: ELLIPSIS}), fillWidth()]);
    shown.rows.forEach(({input, output}, index) => {
        const row = tree.add(root, `row${index}`, [fixedSize(shown.width, shown.rowHeight), paddedRow(look.paddingX, look.pinGap)]);
        if (input !== undefined) addPin(tree, row, "in", input, look);
        const literal = input?.literal, value = output?.value;
        if (literal !== undefined) tree.add(row, "literal", [Object.assign(textOf(literal, look.literal), {overflow: ELLIPSIS}), fillWidth()]);
        if (value !== undefined) tree.add(row, "value", [Object.assign(textOf(value, look.debug.value), {overflow: ELLIPSIS, alignX: AT_END, trailingColumns: VALUE_GAP_COLUMNS}), fillWidth()]);
        if (literal === undefined && value === undefined) tree.add(row, "spacer", [fillWidth()]);
        if (output !== undefined) addPin(tree, row, "out", output, look);
    });
}
