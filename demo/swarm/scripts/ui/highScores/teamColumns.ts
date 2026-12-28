import type {Entity, World} from "@jsengine/engine/core";
import {HighScoreMode} from "../../progress/highScores";
import {SwarmUiFit} from "../look/lookComponents";
import {drawsInCells, fittedScale, screenSpaceOf} from "../look/uiSpace";
import {SwarmHighScoresWidths} from "./highScoresComponents";

const NO_COLUMNS = 0;

function hasRoomFor(world: World, fit: Readonly<SwarmUiFit>, columns: number): boolean {
    const screen = screenSpaceOf(world);
    return drawsInCells(world) ? screen.columns >= columns : fittedScale({...fit, columns}, screen) === fittedScale(fit, screen);
}

export function widenForTeams(world: World, panel: Entity): void {
    const widths = world.entityManager.getComponent<SwarmHighScoresWidths>(panel, SwarmHighScoresWidths), fit = world.entityManager.getComponent<SwarmUiFit>(panel, SwarmUiFit);
    if (widths === undefined || fit === undefined) return;
    const {panelColumns, widePanelColumns} = widths, columns = hasRoomFor(world, {...fit, columns: panelColumns}, widePanelColumns) ? widePanelColumns : panelColumns;
    if (fit.columns === columns) return;
    fit.columns = columns;
    fit.fixedColumns = columns;
}

export function nameColumnsIn(world: World, panel: Entity, mode: HighScoreMode): number {
    const widths = world.entityManager.getComponent<SwarmHighScoresWidths>(panel, SwarmHighScoresWidths), fit = world.entityManager.getComponent<SwarmUiFit>(panel, SwarmUiFit);
    if (widths === undefined) return NO_COLUMNS;
    if (mode === HighScoreMode.Solo) return widths.playerNameColumns;
    return fit?.columns === widths.widePanelColumns ? widths.wideTeamNameColumns : widths.teamNameColumns;
}
