import type {Component, Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {lineWidthUnits, SCROLLBAR_THICKNESS_UNITS, UiBox, UiLayout, UiRect} from "@jsengine/engine/ui";
import type {UiTextMetrics} from "@jsengine/engine/ui";
import {boxPaintOf} from "@jsengine/engine/ui/boxPaint";
import type {ChipAccess} from "../../model/entitySystemsPanel";
import type {SystemQueryChip} from "../../model/systemInspectorSummary";
import {rowLayout, textOf} from "./dialogTree";
import type {EditorAppLook} from "./editorAppLook";
import {WINDOW_SHAPES_PX} from "./windowShapes";
import type {EditorAppSystemsLook} from "./systemsLook";
import type {UiTreeBuilder} from "./uiTreeBuilder";

const SIDES = 2;
const NO_WIDTH = 0;
const OUTLINE_EDGES = "all";
const UNDERLINE_EDGES = "bottom";
const OVERLINE_EDGES = "top";

export function showPadding(world: World, entity: Entity, paddingX: number, paddingY: number): void {
    const layout = world.entityManager.getComponent<UiLayout>(entity, UiLayout);
    if (layout === undefined || (layout.paddingLeft === paddingX && layout.paddingRight === paddingX && layout.paddingTop === paddingY && layout.paddingBottom === paddingY)) return;
    layout.paddingLeft = layout.paddingRight = paddingX;
    layout.paddingTop = layout.paddingBottom = paddingY;
}

export function contentWidthOf(world: World, entity: Entity, insetX: number): number {
    const rect = world.entityManager.getComponent<UiRect>(entity, UiRect);
    return rect === undefined ? NO_WIDTH : Math.max(NO_WIDTH, rect.width - SIDES * insetX - SCROLLBAR_THICKNESS_UNITS);
}

export function chipColor(access: ChipAccess, look: EditorAppSystemsLook, appLook: EditorAppLook): TextColor {
    if (access === "write") return look.writeColor;
    return access === "read" ? appLook.text : appLook.note;
}

export function chipWidth(chip: SystemQueryChip, look: EditorAppSystemsLook, metrics: UiTextMetrics): number {
    return lineWidthUnits(chip.typeName, metrics) + SIDES * look.chipPaddingX;
}

export function wrapByWidth<T>(items: readonly T[], widthOf: (item: T) => number, gap: number, availableWidth: number): T[][] {
    const lines: T[][] = [];
    let line: T[] = [], used = NO_WIDTH;
    for (const item of items) {
        const width = widthOf(item);
        const needed = line.length === 0 ? width : used + gap + width;
        if (line.length > 0 && needed > availableWidth) {
            lines.push(line);
            line = [item];
            used = width;
            continue;
        }
        line.push(item);
        used = needed;
    }
    if (line.length > 0) lines.push(line);
    return lines;
}

export function chipLines(chips: readonly SystemQueryChip[], availableWidth: number, look: EditorAppSystemsLook, metrics: UiTextMetrics): SystemQueryChip[][] {
    return wrapByWidth(chips, chip => chipWidth(chip, look, metrics), look.chipGap, availableWidth);
}

function chipParts(chip: SystemQueryChip, look: EditorAppSystemsLook, appLook: EditorAppLook): Component[] {
    const parts: Component[] = [textOf(chip.typeName, chipColor(chip.access, look, appLook)), Object.assign(new UiLayout(), {paddingLeft: look.chipPaddingX, paddingRight: look.chipPaddingX})];
    const outline = look.chipOutlineOrNone;
    if (outline === undefined) return parts;
    const hairlineColor = chip.access === "write" ? look.writeColor : outline;
    return [...parts, Object.assign(new UiBox(), {cornerRadius: look.chipCornerRadius}), boxPaintOf({hairlineEdges: OUTLINE_EDGES, hairlinePx: WINDOW_SHAPES_PX.hairline, hairlineColor})];
}

export function addChipLines(tree: UiTreeBuilder, parent: Entity, name: string, lines: readonly (readonly SystemQueryChip[])[], look: EditorAppSystemsLook, appLook: EditorAppLook): void {
    lines.forEach((line, lineIndex) => {
        const row = tree.add(parent, `${name}${lineIndex}`, [rowLayout(look.chipGap)]);
        line.forEach((chip, chipIndex) => tree.add(row, `${name}${lineIndex}Chip${chipIndex}`, chipParts(chip, look, appLook)));
    });
}

export function dividerParts(colorOrNone: TextColor | undefined): Component[] {
    return colorOrNone === undefined ? [] : [boxPaintOf({hairlineEdges: UNDERLINE_EDGES, hairlinePx: WINDOW_SHAPES_PX.hairline, hairlineColor: colorOrNone})];
}

export function topDividerParts(colorOrNone: TextColor | undefined): Component[] {
    return colorOrNone === undefined ? [] : [boxPaintOf({hairlineEdges: OVERLINE_EDGES, hairlinePx: WINDOW_SHAPES_PX.hairline, hairlineColor: colorOrNone})];
}
