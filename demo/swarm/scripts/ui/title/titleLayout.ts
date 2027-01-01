import type {Entity, World} from "@jsengine/engine/core";
import {UiLayout} from "@jsengine/engine/ui";
import type {SwarmHudConfig} from "../../../generated/resources";
import {rowCount} from "../hud/hudTable";
import {SwarmUiFit} from "../look/lookComponents";
import {arrangedLayout, Arrangement} from "../look/panelLayout";
import {drawsInCells, fittedScale, uncoveredSpaceOf} from "../look/uiSpace";
import type {TitleInfo} from "./titleInfo";

const UNSCALED = 1;
const BORDER_ROWS = 2;
const PROMPT_ROWS = 1;
const PANEL_GAPS = 2;
const NO_GAP_ROWS = 0;
const GAP_ROWS = 1;
const ROW_GAP_COLUMNS = 1;
const LOGO_SHOWN = true;
const LOGO_HIDDEN = false;

export interface TitleSpace {
    readonly arrangement: Arrangement;
    readonly rows: number;
    readonly gapRows: number;
}

export interface InfoFit {
    readonly gapRows: number;
    readonly logoShown: boolean;
}

function setGap(world: World, node: Entity, gap: number): void {
    const layout = world.entityManager.getComponent<UiLayout>(node, UiLayout);
    if (layout !== undefined && layout.gap !== gap) layout.gap = gap;
}

export function arrangeTitle(world: World, titlePanel: Entity, body: Entity, config: SwarmHudConfig): TitleSpace {
    const entities = world.entityManager, space = uncoveredSpaceOf(world), {arrangement, columns, rows} = arrangedLayout(world, config.title.layout, space);
    const fit = entities.getComponent<SwarmUiFit>(titlePanel, SwarmUiFit), layout = entities.getComponent<UiLayout>(body, UiLayout);
    if (layout !== undefined && layout.direction !== arrangement) layout.direction = arrangement;
    const gapRows = drawsInCells(world) && space.rows < config.logo.fullScreenRows ? NO_GAP_ROWS : GAP_ROWS;
    setGap(world, titlePanel, gapRows);
    setGap(world, body, arrangement === Arrangement.Row ? ROW_GAP_COLUMNS : gapRows);
    if (fit === undefined) return {arrangement, rows: space.rows, gapRows};
    fit.columns = columns;
    fit.rows = rows;
    return {arrangement, rows: space.rows / (drawsInCells(world) ? UNSCALED : fittedScale(fit, space)), gapRows};
}

export function fittedInfo(space: TitleSpace, info: TitleInfo, menuRows: number, logoRows: number): InfoFit {
    const blocks = [info.heading.length, info.body.length, rowCount(info.columns.map(column => column.lines)), info.note.length].filter(rows => rows > 0);
    const textRows = BORDER_ROWS + blocks.reduce((total, rows) => total + rows, 0), roomyRows = textRows + (blocks.length - 1) * GAP_ROWS;
    const around = PROMPT_ROWS + PANEL_GAPS * space.gapRows;
    const wholeRows = (panelRows: number): number => around + (space.arrangement === Arrangement.Row ? Math.max(panelRows, menuRows) : panelRows + space.gapRows + menuRows);
    if (wholeRows(roomyRows) + logoRows <= space.rows) return {gapRows: GAP_ROWS, logoShown: LOGO_SHOWN};
    if (wholeRows(textRows) + logoRows <= space.rows) return {gapRows: NO_GAP_ROWS, logoShown: LOGO_SHOWN};
    return {gapRows: NO_GAP_ROWS, logoShown: LOGO_HIDDEN};
}
