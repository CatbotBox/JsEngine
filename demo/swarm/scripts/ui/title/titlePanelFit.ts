import type {Entity, World} from "@jsengine/engine/core";
import {Children} from "@jsengine/engine/translation";
import {UiLayout, UiRect} from "@jsengine/engine/ui";

const NO_TEXT = "";
const NO_GAP = 0;
const NOT_LAID_OUT = 0;
const LOGO_GAP_ROWS = 1;
const LOGO_SHOWN = true;
const LOGO_HIDDEN = false;
const NO_CHILDREN: readonly Entity[] = [];

export interface FittedTitlePanel {
    readonly lines: readonly string[];
    readonly logoShown: boolean;
}

export function freeTitleRows(world: World, titlePanel: Entity, replaceable: readonly Entity[], screenRows: number): number {
    const entityManager = world.entityManager, gap = entityManager.getComponent<UiLayout>(titlePanel, UiLayout)?.gap ?? NO_GAP;
    let rows = Math.floor(screenRows);
    for (const child of entityManager.getComponent<Children>(titlePanel, Children)?.children ?? NO_CHILDREN) {
        if (!replaceable.includes(child)) rows -= (entityManager.getComponent<UiRect>(child, UiRect)?.height ?? NOT_LAID_OUT) + gap;
    }
    return rows;
}

export function fittedTitlePanel(lines: readonly string[], freeRows: number, logoRows: number): FittedTitlePanel {
    if (lines.length + logoRows + LOGO_GAP_ROWS <= freeRows) return {lines, logoShown: LOGO_SHOWN};
    return {lines: lines.length <= freeRows ? lines : lines.filter(line => line !== NO_TEXT), logoShown: LOGO_HIDDEN};
}
