import type {Component, Entity} from "@jsengine/engine/core";
import {UiBox, UiFocusable, UiHitTest, UiLayout, UiOffset, UiText, UiToggle, UiTooltip} from "@jsengine/engine/ui";
import type {UiTextAlign, UiTextOverflow} from "@jsengine/engine/ui";
import {boxPaintOf} from "@jsengine/engine/ui/boxPaint";
import type {BlueprintReportPinDirection} from "../../model/blueprints";
import {EditorAppBlueprintLiteral, EditorAppBlueprintSetting} from "./blueprintComponents";
import type {EditorAppBlueprintLook} from "./blueprintLook";
import type {BlueprintNodeBox} from "./blueprintNodeBoxes";
import type {ShownNode, ShownPin, ShownSetting} from "./blueprintShownNodes";
import {fillWidth, fixedSize, textOf} from "./dialogTree";
import {plainButton} from "./inspectorDrawer";
import type {UiTreeBuilder} from "./uiTreeBuilder";

const ELLIPSIS: UiTextOverflow = "ellipsis";
const AT_END: UiTextAlign = "end";
const NO_GAP = 0;
const VALUE_GAP_COLUMNS = 1;
const NOT_IN_TAB_ORDER = -1;
const UNFOCUSABLE_BY_CLICK = false;

export function paddedRow(paddingX: number, gap: number): UiLayout {
    return Object.assign(new UiLayout(), {direction: "row", align: "center", gap, paddingLeft: paddingX, paddingRight: paddingX});
}

function literalOf(nodeId: string, pin: string): EditorAppBlueprintLiteral {
    return Object.assign(new EditorAppBlueprintLiteral(), {node: nodeId, pin});
}

function settingMarkerOf(nodeId: string, setting: string): EditorAppBlueprintSetting {
    return Object.assign(new EditorAppBlueprintSetting(), {node: nodeId, setting});
}

function checkboxParts(checked: boolean): Component[] {
    return [
        Object.assign(new UiToggle(), {on: checked}), plainButton(), new UiText(),
        Object.assign(new UiFocusable(), {tabIndex: NOT_IN_TAB_ORDER, focusOnClick: UNFOCUSABLE_BY_CLICK}), Object.assign(new UiHitTest(), {mode: "never"}),
    ];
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

export function addPin(tree: UiTreeBuilder, row: Entity, side: BlueprintReportPinDirection, pin: ShownPin, look: EditorAppBlueprintLook): void {
    const name = textOf(pin.name, look.text);
    if (side === "in" && pin.glyph !== undefined) tree.add(row, "inGlyph", [textOf(pin.glyph, pin.color)]);
    tree.add(row, `${side}Name`, [name]);
    if (side === "out" && pin.glyph !== undefined) tree.add(row, "outGlyph", [textOf(pin.glyph, pin.color)]);
}

export function addSettingName(tree: UiTreeBuilder, row: Entity, setting: ShownSetting, look: EditorAppBlueprintLook): void {
    tree.add(row, "settingName", [textOf(setting.name, look.text)]);
}

export function addNodeParts(tree: UiTreeBuilder, root: Entity, shown: ShownNode, look: EditorAppBlueprintLook): void {
    const header = tree.add(root, "header", [fixedSize(shown.width, shown.headerHeight), Object.assign(new UiBox(), {background: shown.header}), paddedRow(look.paddingX, NO_GAP)]);
    if (shown.breakpointGlyph !== undefined) tree.add(header, "breakpoint", [textOf(shown.breakpointGlyph, look.debug.breakpoint)]);
    tree.add(header, "title", [Object.assign(textOf(shown.title, look.headerText), {overflow: ELLIPSIS}), fillWidth()]);
    if (shown.badge !== undefined) tree.add(header, "badge", [textOf(shown.badge, look.badge)]);
    shown.rows.forEach(({input, output, setting}, index) => {
        const row = tree.add(root, `row${index}`, [fixedSize(shown.width, shown.rowHeight), paddedRow(look.paddingX, look.pinGap)]);
        if (input !== undefined) addPin(tree, row, "in", input, look);
        const literal = input?.literal, checked = input?.checked, value = output?.value;
        if (input !== undefined && literal !== undefined) tree.add(row, "literal", [Object.assign(textOf(literal, look.literal), {overflow: ELLIPSIS}), fillWidth(), literalOf(shown.id, input.name)]);
        if (input !== undefined && checked !== undefined) {
            const host = tree.add(row, "literal", [fillWidth(), paddedRow(NO_GAP, NO_GAP), Object.assign(new UiHitTest(), {mode: "always"}), literalOf(shown.id, input.name)]);
            tree.add(host, "checkbox", checkboxParts(checked));
        }
        if (setting !== undefined) {
            addSettingName(tree, row, setting, look);
            tree.add(row, "setting", [Object.assign(textOf(setting.text, look.literal), {overflow: ELLIPSIS}), fillWidth(), settingMarkerOf(shown.id, setting.name)]);
        }
        if (value !== undefined) tree.add(row, "value", [Object.assign(textOf(value, look.debug.value), {overflow: ELLIPSIS, alignX: AT_END, trailingColumns: VALUE_GAP_COLUMNS}), fillWidth()]);
        if (literal === undefined && checked === undefined && value === undefined && setting === undefined) tree.add(row, "spacer", [fillWidth()]);
        if (output !== undefined) addPin(tree, row, "out", output, look);
    });
}
