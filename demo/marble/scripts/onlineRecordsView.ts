import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Component, ComponentCtor, Entity, World} from "@jsengine/engine/core";
import {leaderboardSettingsOf, MOST_SHOWN_ROWS, playerNameText, shownLeaderboardOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey, ShownLeaderboardRow} from "@jsengine/engine/leaderboards";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, UiBox, writeUiText} from "@jsengine/engine/ui";
import {boxPaintOf, UI_HAIRLINE_EDGES} from "@jsengine/engine/ui/boxPaint";
import type {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {TextColor} from "@jsengine/engine/rendering";
import {MarbleConfig, MarbleUiStyle} from "../generated/resources";
import {secondsText} from "./levels";
import {MarbleMenuAction, OnlineListPart, OnlineRecordBar, OnlineRecordCell, OnlineRecordColumn, OnlineRecordsStatus, OnlineRecordsTable, RecordsTab, RecordsTabRow, RecordsView, RecordsViewPart, UnsentRecordText} from "./menuComponents";
import type {MarbleMenuButton} from "./menuComponents";
import {arrangeOffered} from "./offeredLayout";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";

const ROW_PREFAB_FIELD = "MarbleConfig.records.online.rowPrefab";
const NO_TEXT = "";
const TAB_RIM_PX = 2;
const SHOWN = true;

interface RecordRow {
    readonly root: Entity;
    readonly bar: Entity;
    readonly cells: ReadonlyMap<OnlineRecordColumn, Entity>;
}

const NO_RECORD_ROWS: readonly RecordRow[] = [];

function showAtOnce(world: World, entity: Entity, shown: boolean): void {
    const entityManager = world.entityManager;
    if (entityManager.exists(entity) && entityManager.isEnabled(entity) !== shown) entityManager.setEnabledState(entity, shown);
}

export class OnlineRecordsView {
    private _rows: readonly RecordRow[] = NO_RECORD_ROWS;
    private _config!: MarbleConfig;
    private _style!: MarbleUiStyle;

    public constructor(private readonly _menu: GameMenu<MarbleMenuButton>) {
    }

    public offer(world: World): void {
        const settings = leaderboardSettingsOf(world);
        this._config = world.resources.get(MarbleConfig);
        this._style = world.resources.get(MarbleUiStyle);
        for (const entity of this._menu.entities) this.arrange(world, entity);
        writeUiText(world, this._menu.buttonOf(MarbleMenuAction.ShowDeviceRecords), settings.thisDevice);
        writeUiText(world, this._menu.buttonOf(MarbleMenuAction.ShowOnlineRecords), settings.online);
        showAtOnce(world, this.partWith(world, this._menu.entities, RecordsTabRow), SHOWN);
        this._rows = Array.from({length: MOST_SHOWN_ROWS}, () => this.addRow(world));
    }

    public show(world: World, view: RecordsView): void {
        const entityManager = world.entityManager;
        for (const entity of this._menu.entities) {
            const part = entityManager.getComponent<RecordsViewPart>(entity, RecordsViewPart), tab = entityManager.getComponent<RecordsTab>(entity, RecordsTab);
            if (part !== undefined) showAtOnce(world, entity, part.view === view);
            if (tab !== undefined) tab.shown = tab.view === view;
        }
    }

    public fill(world: World, key: LeaderboardKey, gemTotal: number): void {
        const {rows, statusText, unsentScoreOrNone} = shownLeaderboardOf(world, key), {texts, online} = this._config.records;
        this._rows.forEach((row, index) => this.fillRow(world, row, rows[index], gemTotal));
        this.showListParts(world, rows.length === 0);
        this._menu.write(OnlineRecordsStatus, statusText);
        const time = unsentScoreOrNone === undefined ? NO_TEXT : formatHudText(texts.timeText, {time: secondsText(unsentScoreOrNone)});
        this._menu.write(UnsentRecordText, unsentScoreOrNone === undefined ? NO_TEXT : formatHudText(online.unsentText, {notSent: leaderboardSettingsOf(world).notSent, time}));
        writeUiText(world, this._menu.buttonOf(MarbleMenuAction.EnterName), playerNameText(world));
    }

    private showListParts(world: World, isEmpty: boolean): void {
        for (const entity of this._menu.entities) {
            const part = world.entityManager.getComponent<OnlineListPart>(entity, OnlineListPart);
            if (part !== undefined) showAtOnce(world, entity, part.whenEmpty === isEmpty);
        }
    }

    private arrange(world: World, entity: Entity): void {
        arrangeOffered(world, entity);
        if (world.entityManager.hasComponent(entity, RecordsTab)) world.entityManager.addComponent(entity, boxPaintOf({hairlineEdges: UI_HAIRLINE_EDGES.none, hairlinePx: TAB_RIM_PX}));
    }

    private addRow(world: World): RecordRow {
        const entityManager = world.entityManager, prefab = requirePrefab(this._config.records.online.rowPrefab, ROW_PREFAB_FIELD, MARBLE_CONFIG_FILE);
        const {root, entities} = world.resources.get(PrefabSpawner).spawn(entityManager, prefab), cells = new Map<OnlineRecordColumn, Entity>();
        entityManager.addComponent(root, new Parent(this.partWith(world, this._menu.entities, OnlineRecordsTable)));
        for (const entity of entities) {
            const cell = entityManager.getComponent<OnlineRecordCell>(entity, OnlineRecordCell);
            if (cell !== undefined) cells.set(cell.column, entity);
        }
        return {root, cells, bar: this.partWith(world, entities, OnlineRecordBar)};
    }

    private partWith(world: World, entities: readonly Entity[], marker: ComponentCtor<Component>): Entity {
        return entities.find(entity => world.entityManager.hasComponent(entity, marker)) ?? NULL_ENTITY;
    }

    private fillRow(world: World, {root, bar, cells}: RecordRow, shownOrNone: ShownLeaderboardRow | undefined, gemTotal: number): void {
        showAtOnce(world, root, shownOrNone !== undefined);
        if (shownOrNone === undefined) return;
        const {place, name, score, details, isOwn, followsGap} = shownOrNone, {texts, online} = this._config.records;
        const box = world.entityManager.getComponent<UiBox>(bar, UiBox), fill = isOwn ? this._style.button.hoverFill : TextColor.DEFAULT;
        if (box !== undefined && box.background !== fill) box.background = fill;
        showAtOnce(world, cells.get(OnlineRecordColumn.Gap) ?? NULL_ENTITY, followsGap);
        const color = isOwn ? online.ownRowColor : online.rowColor;
        const write = (column: OnlineRecordColumn, text: string): void => writeUiText(world, cells.get(column) ?? NULL_ENTITY, text, color);
        write(OnlineRecordColumn.Place, formatHudText(online.placeText, {place}));
        write(OnlineRecordColumn.Name, name);
        write(OnlineRecordColumn.Time, formatHudText(texts.timeText, {time: secondsText(score)}));
        write(OnlineRecordColumn.Falls, formatHudText(texts.fallsText, {falls: details.falls}));
        write(OnlineRecordColumn.Gems, formatHudText(texts.gemsText, {gems: details.gems, total: gemTotal}));
    }
}
