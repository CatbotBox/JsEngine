import {isQuickPlayOffered} from "@jsengine/engine/coop";
import {NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {leaderboardSettingsOf, leaderboardsOf, playerNameText, RestedRefresh, shownLeaderboardOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, showUiNode, UiButton, UiFocus, UiTextMetricsWatch, uiTextMetricsOf, writeUiText} from "@jsengine/engine/ui";
import {TanksConfig} from "../../../generated/config";
import {fineArtOf} from "../../art/tanksArt";
import {PlateStyle} from "../../art/plateArt";
import {difficultyAt} from "../../campaign";
import {otherModeOf, soloTableOf} from "../../progress/onlineScores";
import {nextRecordTable} from "../../progress/progress";
import type {RecordTable} from "../../progress/progress";
import {leaderboardOf} from "../../progress/recordBoards";
import {TanksMenuAction, TanksMenuNote} from "../menu/menuComponents";
import type {TanksMenu} from "../menu/menuPage";
import {openTanksNameMenu} from "../menu/nameMenu";
import {UiPlates} from "../skin/uiPlates";
import {titleMenuOf} from "../title/titleMenu";
import {arrangeOffered, closeGapsForCoveredEdges} from "../menu/offeredLayout";
import {OnlineRecordRows} from "./onlineRecordRows";
import {TanksOnlineRows, TanksOnlineStatus, TanksOnlineUnsent, TanksRecordsContent, TanksRecordsPart, TanksRecordsTabs} from "./onlineRecordsComponents";
import {TanksRecordsDifficulty} from "./recordsComponents";
import {difficultyFormatOf, onlineTableButtonOf, tableButtonOf} from "./recordsText";
import {widenForTeams} from "./teamWidth";

const NO_REVISION = -1;
const NO_TEXT = "";
const FACT_SEPARATOR = "   ";
const SHOWN = true;

type RecordsTabAction = typeof TanksMenuAction.ShowDeviceRecords | typeof TanksMenuAction.ShowOnlineRecords;

const TABS: readonly RecordsTabAction[] = [TanksMenuAction.ShowDeviceRecords, TanksMenuAction.ShowOnlineRecords];

interface ShownBoard {
    readonly table: RecordTable;
    readonly difficulty: string;
    readonly key: LeaderboardKey;
}

export class OnlineRecords {
    private readonly _nameMenu = new NameMenuWatch();
    private readonly _loading = new RestedRefresh();
    private readonly _rows = new OnlineRecordRows();
    private readonly _textMetrics = new UiTextMetricsWatch();
    private _offered = false;
    private _teamsOffered = false;
    private _tab: RecordsTabAction = TanksMenuAction.ShowDeviceRecords;
    private _board: ShownBoard | undefined;
    private _shownRevision = NO_REVISION;

    public constructor(private readonly _menu: TanksMenu) {
    }

    public get isShown(): boolean {
        return this._tab === TanksMenuAction.ShowOnlineRecords;
    }

    public reset(): void {
        this._offered = this._teamsOffered = false;
        this._tab = TanksMenuAction.ShowDeviceRecords;
        this._loading.cancel();
    }

    public tableAfter(table: RecordTable): RecordTable {
        return this._teamsOffered ? nextRecordTable(table) : otherModeOf(table);
    }

    public nameMenuTakesInput(world: World): boolean {
        const phase = this._nameMenu.phaseIn(world);
        if (phase === NameMenuPhase.JustClosed && this.isShown) this.load(world);
        return phase !== NameMenuPhase.Closed;
    }

    public choose(world: World, action: TanksMenuAction | undefined): void {
        if (action === TanksMenuAction.EnterName) openTanksNameMenu(world);
        else if (action === TanksMenuAction.ShowDeviceRecords || action === TanksMenuAction.ShowOnlineRecords) this.turnTo(world, action);
    }

    public update(world: World): void {
        this.followOffer(world);
        if (!this._offered) return;
        this.followTeamsOffer(world);
        if (this.isShown) this.followBoard(world);
        this.paintTabs(world);
    }

    public keepUncovered(world: World, screenRows: number): void {
        if (!this._offered) return;
        for (const entity of this._menu.entities) closeGapsForCoveredEdges(world, entity, screenRows);
    }

    private followOffer(world: World): void {
        if (this._offered || !leaderboardsOf(world).offered) return;
        const settings = leaderboardSettingsOf(world);
        this._offered = true;
        for (const entity of this._menu.entities) arrangeOffered(world, entity);
        this._menu.show(TanksRecordsTabs, SHOWN);
        this.writeButton(world, TanksMenuAction.ShowDeviceRecords, settings.thisDevice);
        this.writeButton(world, TanksMenuAction.ShowOnlineRecords, settings.online);
        this._rows.addTo(world, this._menu.entities.find(entity => world.entityManager.hasComponent(entity, TanksOnlineRows)) ?? NULL_ENTITY);
    }

    private followTeamsOffer(world: World): void {
        if (this._teamsOffered || !isQuickPlayOffered(world)) return;
        this._teamsOffered = true;
        for (const entity of this._menu.entities) widenForTeams(world, entity, this._teamsOffered);
        this._shownRevision = NO_REVISION;
    }

    private turnTo(world: World, tab: RecordsTabAction): void {
        this._tab = tab;
        this._menu.focus(tab);
        if (this.isShown) this.load(world);
        else {
            this._loading.cancel();
            this.showParts(world, TanksRecordsContent.Device);
        }
    }

    private load(world: World): void {
        this._board = this.wantedBoard(world);
        this._shownRevision = NO_REVISION;
        this._loading.now(world, this._board.key);
    }

    private wantedBoard(world: World): ShownBoard {
        const menu = titleMenuOf(world), table = this._teamsOffered ? menu.recordTable : soloTableOf(menu.recordTable), difficulty = difficultyAt(world.resources.get(TanksConfig), menu.difficulty).name;
        return {table, difficulty, key: leaderboardOf(table, difficulty)};
    }

    private followBoard(world: World): void {
        const wanted = this.wantedBoard(world);
        if (wanted.table !== this._board?.table || wanted.difficulty !== this._board.difficulty) {
            this._board = wanted;
            this._shownRevision = NO_REVISION;
            this._loading.afterRest(wanted.key);
        }
        this._loading.update(world);
        const revision = leaderboardsOf(world).revision;
        if (!this._textMetrics.changed(uiTextMetricsOf(world)) && revision === this._shownRevision) return;
        this._shownRevision = revision;
        this.showBoard(world, wanted);
    }

    private showBoard(world: World, {table, difficulty, key}: ShownBoard): void {
        const {records, hud} = world.resources.get(TanksConfig), {rows, statusText, unsentScoreOrNone} = shownLeaderboardOf(world, key);
        const hasRows = rows.length > 0, unsentText = unsentScoreOrNone === undefined ? NO_TEXT : formatHudText(records.online.unsentFormat, {notSent: leaderboardSettingsOf(world).notSent, score: unsentScoreOrNone});
        this._menu.write(TanksRecordsDifficulty, formatHudText(difficultyFormatOf(records, table), {difficulty}), TextColor.packedRgb(hud.textRgb));
        writeUiText(world, this._menu.buttonOf(TanksMenuAction.RecordsTable), this.tableButtonAfter(world, table));
        this.writeButton(world, TanksMenuAction.EnterName, playerNameText(world));
        this._menu.write(TanksOnlineStatus, statusText);
        this._menu.write(TanksOnlineUnsent, unsentText);
        this._menu.write(TanksMenuNote, hasRows ? [statusText, unsentText].filter(text => text !== NO_TEXT).join(FACT_SEPARATOR) : NO_TEXT, TextColor.packedRgb(hud.dimTextRgb));
        this._rows.fill(world, table, rows);
        this.showParts(world, hasRows ? TanksRecordsContent.OnlineList : TanksRecordsContent.OnlineMessage);
    }

    private tableButtonAfter(world: World, table: RecordTable): string {
        const {records} = world.resources.get(TanksConfig);
        return this._teamsOffered ? tableButtonOf(records, nextRecordTable(table)) : onlineTableButtonOf(records, otherModeOf(soloTableOf(table)));
    }

    private showParts(world: World, content: TanksRecordsContent): void {
        for (const entity of this._menu.entities) {
            const part = world.entityManager.getComponent<TanksRecordsPart>(entity, TanksRecordsPart);
            if (part !== undefined) showUiNode(world, entity, part.shownFor === content || (this.isShown && part.shownFor === TanksRecordsContent.Online));
        }
    }

    private writeButton(world: World, action: TanksMenuAction, text: string): void {
        writeUiText(world, this._menu.buttonOf(action), formatHudText(world.resources.get(TanksConfig).records.online.buttonFormat, {text}));
    }

    private paintTabs(world: World): void {
        const focused = world.resources.getOrCreate(UiFocus).focused;
        for (const action of TABS) {
            const tab = this._menu.buttonOf(action);
            this.paintTab(world, tab, action === this._tab, tab === focused);
        }
    }

    private paintTab(world: World, tab: Entity, isChosen: boolean, isFocused: boolean): void {
        const button = world.entityManager.getComponent<UiButton>(tab, UiButton), {chosenTabRgb, chosenTabFillRgb} = world.resources.get(TanksConfig).records.online;
        if (button === undefined) return;
        const isPlated = fineArtOf(world) !== undefined, foreground = isChosen && !isFocused ? TextColor.packedRgb(chosenTabRgb) : TextColor.DEFAULT;
        const background = isChosen && !isPlated ? TextColor.packedRgb(chosenTabFillRgb) : TextColor.DEFAULT;
        if (button.foreground !== foreground) button.foreground = foreground;
        if (button.background !== background) button.background = background;
        if (isPlated) world.resources.getOrCreate(UiPlates).ask(tab, PlateStyle.Mark, chosenTabRgb, isChosen && !isFocused);
    }
}
