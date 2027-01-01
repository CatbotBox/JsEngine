import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {fittedTeamName, MOST_SHOWN_ROWS} from "@jsengine/engine/leaderboards";
import type {ShownLeaderboardRow} from "@jsengine/engine/leaderboards";
import {TextColor} from "@jsengine/engine/rendering";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {showUiNode, UiSize, uiTextMetricsOf, writeUiText} from "@jsengine/engine/ui";
import {TanksConfig} from "../../../generated/resources";
import {PlateStyle} from "../../art/plateArt";
import {plateUiBox} from "../../hud/uiTexts";
import {isSoloTable} from "../../progress/onlineScores";
import type {RecordTable} from "../../progress/progress";
import {reachedIn} from "../../progress/recordBoards";
import {TANKS_CONFIG_FILE} from "../../session";
import {TanksOnlineBar, TanksOnlineCell, TanksOnlineGap, TanksOnlineName} from "./onlineRecordsComponents";
import type {TanksRecordsField} from "./recordsComponents";
import {recordsColumnLabel, recordsValueText} from "./recordsText";
import {widenForTeams} from "./teamWidth";

const ROW_PREFAB_FIELD = "TanksConfig.records.online.rowPrefab";
const FIRST_PLACE = 1;
const NO_DATE = "";
const NO_BORDER = "none";
const SHOWN = true;

interface RecordRow {
    readonly root: Entity;
    readonly gap: Entity;
    readonly bar: Entity;
    readonly name: Entity;
    readonly cells: ReadonlyMap<TanksRecordsField, Entity>;
}

const NO_ROWS: readonly RecordRow[] = [];

export class OnlineRecordRows {
    private _heads: RecordRow | undefined;
    private _rows: readonly RecordRow[] = NO_ROWS;

    public addTo(world: World, list: Entity): void {
        this._heads = this.addRow(world, list);
        this._rows = Array.from({length: MOST_SHOWN_ROWS}, () => this.addRow(world, list));
    }

    public fill(world: World, table: RecordTable, shown: readonly ShownLeaderboardRow[]): void {
        if (this._heads !== undefined) this.fillHeads(world, this._heads, table);
        this._rows.forEach((row, index) => this.fillRow(world, row, table, shown[index]));
    }

    private addRow(world: World, list: Entity): RecordRow {
        const entityManager = world.entityManager, prefab = requirePrefab(world.resources.get(TanksConfig).records.online.rowPrefab, ROW_PREFAB_FIELD, TANKS_CONFIG_FILE);
        const {root, entities} = world.resources.get(PrefabSpawner).spawn(entityManager, prefab), cells = new Map<TanksRecordsField, Entity>();
        const entityWith = (marker: ComponentCtor<Component>): Entity => entities.find(entity => entityManager.hasComponent(entity, marker)) ?? NULL_ENTITY;
        entityManager.addComponent(root, new Parent(list));
        for (const entity of entities) {
            const cell = entityManager.getComponent<TanksOnlineCell>(entity, TanksOnlineCell);
            if (cell !== undefined) cells.set(cell.field, entity);
        }
        return {root, cells, gap: entityWith(TanksOnlineGap), bar: entityWith(TanksOnlineBar), name: entityWith(TanksOnlineName)};
    }

    private fillHeads(world: World, {root, name, cells}: RecordRow, table: RecordTable): void {
        const {columns} = world.resources.get(TanksConfig).records, showsTeams = !isSoloTable(table);
        showUiNode(world, root, SHOWN);
        widenForTeams(world, name, showsTeams);
        writeUiText(world, name, showsTeams ? columns.team : columns.name);
        for (const [field, cell] of cells) writeUiText(world, cell, recordsColumnLabel(columns, field, table));
    }

    private fillRow(world: World, {root, gap, bar, name, cells}: RecordRow, table: RecordTable, shownOrNone: ShownLeaderboardRow | undefined): void {
        showUiNode(world, root, shownOrNone !== undefined);
        this.markOwn(world, bar, shownOrNone?.isOwn === true);
        if (shownOrNone === undefined) return;
        const {records, hud, stages} = world.resources.get(TanksConfig), {place, score, details, isOwn, followsGap} = shownOrNone;
        const entry = {score, stage: reachedIn(table, details), kills: details.kills, date: NO_DATE}, color = TextColor.packedRgb(isOwn ? records.highlightRgb : hud.textRgb);
        showUiNode(world, gap, followsGap);
        this.fillName(world, name, table, shownOrNone.name, color);
        for (const [field, cell] of cells) writeUiText(world, cell, recordsValueText(records, field, entry, place - FIRST_PLACE, stages.length, table), color);
    }

    private fillName(world: World, entity: Entity, table: RecordTable, name: string, color: TextColor): void {
        const showsTeams = !isSoloTable(table);
        widenForTeams(world, entity, showsTeams);
        const width = world.entityManager.getComponent<UiSize>(entity, UiSize)?.width;
        writeUiText(world, entity, showsTeams && width !== undefined ? fittedTeamName(name, width, uiTextMetricsOf(world)) : name, color);
    }

    private markOwn(world: World, bar: Entity, isOwn: boolean): void {
        const {highlightRgb, online} = world.resources.get(TanksConfig).records;
        plateUiBox(world, bar, PlateStyle.Mark, isOwn ? TextColor.packedRgb(online.ownRowFillRgb) : TextColor.DEFAULT, NO_BORDER, TextColor.packedRgb(highlightRgb));
    }
}
