import type {Entity, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {Children} from "@jsengine/engine/translation";
import {UiText} from "@jsengine/engine/ui";
import type {UiTextAlign} from "@jsengine/engine/ui";
import {paintLabel, showNode, showOptionalLines} from "./hudLabels";

export interface TableColumn {
    readonly lines: readonly string[];
    readonly color: TextColor;
    readonly align?: UiTextAlign;
}

const NO_ROWS = 0;
const NO_CHILDREN: readonly Entity[] = [];
const NO_LINES: readonly string[] = [];
const DEFAULT_ALIGN: UiTextAlign = "start";

export function rowCount(columns: readonly (readonly string[])[]): number {
    let rows = NO_ROWS;
    for (const column of columns) rows = Math.max(rows, column.length);
    return rows;
}

export function showTable(world: World, table: Entity, columns: readonly TableColumn[]): void {
    const cells = world.entityManager.getComponent<Children>(table, Children)?.children ?? NO_CHILDREN;
    cells.forEach((cell, index) => {
        const column = columns[index];
        if (column !== undefined) {
            const text = world.entityManager.getComponent<UiText>(cell, UiText), align = column.align ?? DEFAULT_ALIGN;
            if (text !== undefined && text.alignX !== align) text.alignX = align;
            paintLabel(world, cell, column.color);
        }
        showOptionalLines(world, cell, column?.lines ?? NO_LINES);
    });
    showNode(world, table, rowCount(columns.map(column => column.lines)) > NO_ROWS);
}
