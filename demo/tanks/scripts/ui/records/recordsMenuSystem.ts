import {BeforeTranslationSystemGroup, NetworkRoles, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {Camera, ScreenSize, TextColor} from "@jsengine/engine/rendering";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudText, UiText, writeUiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {difficultyAt} from "../../campaign";
import {TANKS_CONFIG_FILE} from "../../session";
import {highScoreTableOf} from "../../progress/highScores";
import type {HighScoreEntry} from "../../progress/highScores";
import {otherModeOf} from "../../progress/onlineScores";
import {highScoresOf, nextRecordTable, RecordTable, tanksProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked} from "../../progress/unlocks";
import {TanksMenuAction, TanksMenuButton, TanksMenuNote} from "../menu/menuComponents";
import {MenuPage} from "../menu/menuPage";
import {STATS_PAGE} from "../stats/statsPage";
import {stepTitleDifficulty, titleMenuOf} from "../title/titleMenu";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksRecordsColumn, TanksRecordsDifficulty} from "./recordsComponents";
import {difficultyFormatOf, recordsColumnText, tableButtonOf} from "./recordsText";
import {OnlineRecords} from "./onlineRecords";
import {ResetConfirm} from "./resetConfirm";

const RECORDS_PREFAB_FIELD = "TanksConfig.menu.recordsPrefab";
const NO_REVISION = -1;
const NO_CHOICE = -1;
const NO_NOTE = "";
const NEXT_DIFFICULTY = 1;
const PREVIOUS_DIFFICULTY = -1;
const SAME_DIFFICULTY = 0;
const NO_ENTRIES: readonly HighScoreEntry[] = [];
const NO_ROWS = 0;
const SCREEN_ROWS = {screenSize: ScreenSize};
const COLUMN_ROWS = {read: {column: TanksRecordsColumn}, write: {label: UiText}};

export class TanksRecordsMenuSystem extends System {
    private _columns = this.createEntityQuery([TanksRecordsColumn, UiText]);
    private _cameras = this.createEntityQuery([Camera, ScreenSize]);
    private readonly _menu = new GameMenu(this, TanksMenuButton);
    private readonly _online = new OnlineRecords(this._menu);
    private readonly _resetConfirm = new ResetConfirm(this);
    private readonly _stats = new MenuPage(this, STATS_PAGE);
    private _actions!: ProjectInputActions;
    private _shownRevision = NO_REVISION;
    private _shownChoice = NO_CHOICE;
    private _shownTable: RecordTable | undefined;
    private _table: readonly HighScoreEntry[] = NO_ENTRIES;
    private _tableKind: RecordTable = RecordTable.Solo;
    private _stages = 0;
    private _config!: TanksConfig;

    override networkRoles(): NetworkRoles {
        return NetworkRoles.Client;
    }

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [TanksTitleMenuSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(TanksState);
        this.requireResourceForUpdate(TanksConfig);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const menu = titleMenuOf(this.world);
        if (!menu.recordsOpen || this.world.resources.get(TanksState).phase !== TanksPhase.Title) {
            menu.recordsOpen = false;
            this.close();
            return;
        }
        if (!this._menu.isOpen) {
            this.open();
            return;
        }
        if (this._stats.isOpen) this._stats.run();
        else if (this._resetConfirm.isOpen) this._resetConfirm.run();
        else if (!this._online.nameMenuTakesInput(this.world)) this.runRecords();
        if (this._menu.isOpen) this.refresh();
    }

    private open(): void {
        const prefab = requirePrefab(this.world.resources.get(TanksConfig).menu.recordsPrefab, RECORDS_PREFAB_FIELD, TANKS_CONFIG_FILE);
        this._menu.openOver(prefab, TanksMenuAction.CloseRecords);
        this._online.reset();
        this._shownRevision = NO_REVISION;
    }

    private close(): void {
        this._stats.close();
        this._resetConfirm.close();
        this._menu.close();
    }

    private runRecords(): void {
        const input = this.world.resources.get(Input), action = this._menu.run(TanksMenuAction.CloseRecords);
        if (action === TanksMenuAction.CloseRecords) {
            titleMenuOf(this.world).recordsOpen = false;
            this.close();
            return;
        }
        if (action === TanksMenuAction.Stats) {
            this._stats.open();
            return;
        }
        if (action === TanksMenuAction.ResetProgress) this._resetConfirm.open();
        if (action === TanksMenuAction.RecordsTable) this.switchTable();
        this._online.choose(this.world, action);
        const step = input.actionPressed(this._actions.navigateLeft) ? PREVIOUS_DIFFICULTY : input.actionPressed(this._actions.navigateRight) ? NEXT_DIFFICULTY : SAME_DIFFICULTY;
        if (step === SAME_DIFFICULTY) return;
        cueMenu(this.world, MenuCue.Move);
        stepTitleDifficulty(this.world, step);
    }

    private switchTable(): void {
        const menu = titleMenuOf(this.world);
        menu.recordTable = this._online.isShown ? otherModeOf(menu.recordTable) : nextRecordTable(menu.recordTable);
    }

    private refresh(): void {
        if (!this._menu.isSpawned) return;
        this._online.update(this.world);
        this._online.keepUncovered(this.world, this._cameras.tryGetSingleton(SCREEN_ROWS)?.screenSize.y ?? NO_ROWS);
        if (this._online.isShown) {
            this._shownRevision = NO_REVISION;
            return;
        }
        const progress = tanksProgressOf(this.world), choice = titleMenuOf(this.world).difficulty, table = titleMenuOf(this.world).recordTable;
        if (progress.revision === this._shownRevision && choice === this._shownChoice && table === this._shownTable) return;
        this._shownRevision = progress.revision;
        this._shownChoice = choice;
        this._shownTable = table;
        const config = this._config = this.world.resources.get(TanksConfig), hud = config.hud;
        const difficulty = difficultyAt(config, choice), unlocked = isDifficultyUnlocked(config, progress.unlocks, choice);
        const records = config.records;
        this._table = highScoreTableOf(highScoresOf(progress, table), difficulty.name);
        this._tableKind = table;
        this._stages = config.stages.length;
        this._menu.write(TanksRecordsDifficulty, formatHudText(difficultyFormatOf(records, table), {difficulty: difficulty.name}), TextColor.packedRgb(unlocked ? hud.textRgb : hud.title.lockedRgb));
        writeUiText(this.world, this._menu.buttonOf(TanksMenuAction.RecordsTable), tableButtonOf(records, nextRecordTable(table)));
        const note = !unlocked ? formatHudText(hud.title.lockedFormat, {hint: difficulty.unlock.hint}) : this._table.length === 0 ? config.records.emptyText : NO_NOTE;
        this._menu.write(TanksMenuNote, note, TextColor.packedRgb(unlocked ? hud.dimTextRgb : hud.title.lockedRgb));
        this._columns.stream(COLUMN_ROWS).consume(({column, label}) => {
            const text = recordsColumnText(this._config.records, column.field, this._table, this._stages, this._tableKind);
            if (label.text === text) return Unchanged;
            label.text = text;
            return undefined;
        });
    }
}
