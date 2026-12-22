import {BeforeTranslationSystemGroup, commandBufferOf, INCLUDING_DISABLED, NetworkRoles, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {projectInputActionsOf} from "../../../generated/inputActions";
import type {ProjectInputActions} from "../../../generated/inputActions";
import {TanksConfig, TanksPhase, TanksState} from "../../../generated/config";
import {difficultyAt} from "../../campaign";
import {highScoreTableOf} from "../../progress/highScores";
import type {HighScoreEntry} from "../../progress/highScores";
import {highScoresOf, nextRecordTable, RecordTable, tanksProgressOf} from "../../progress/progress";
import {isDifficultyUnlocked} from "../../progress/unlocks";
import {TanksMenuAction, TanksMenuButton, TanksMenuNote} from "../menu/menuComponents";
import {MenuNavigator} from "../menu/menuNavigator";
import {MenuPage} from "../menu/menuPage";
import {MenuSound, playChoiceSound, playMenuSound} from "../menu/menuSounds";
import {destroyMenuEntities, showMenuText, spawnMenuPrefab} from "../menu/spawnedMenus";
import {STATS_PAGE} from "../stats/statsPage";
import {TanksTitle} from "../title/titleComponents";
import {stepTitleDifficulty, titleMenuOf} from "../title/titleMenu";
import {TanksTitleMenuSystem} from "../title/titleMenuSystem";
import {TanksRecordsColumn, TanksRecordsDifficulty} from "./recordsComponents";
import {difficultyFormatOf, recordsColumnText, tableButtonOf} from "./recordsText";
import {ResetConfirm} from "./resetConfirm";

const RECORDS_PREFAB_FIELD = "TanksConfig.menu.recordsPrefab";
const NO_REVISION = -1;
const NO_CHOICE = -1;
const NO_NOTE = "";
const NEXT_DIFFICULTY = 1;
const PREVIOUS_DIFFICULTY = -1;
const SAME_DIFFICULTY = 0;
const SHOWN = true;
const HIDDEN = false;
const NO_ENTRIES: readonly HighScoreEntry[] = [];
const COLUMN_ROWS = {read: {column: TanksRecordsColumn}, write: {label: UiText}};
const BUTTON_ROWS = {read: {button: TanksMenuButton}, write: {label: UiText}};

export class TanksRecordsMenuSystem extends System {
    private _titles = this.createEntityQuery([TanksTitle]);
    private _columns = this.createEntityQuery([TanksRecordsColumn, UiText]);
    private _buttons = this.createEntityQuery([TanksMenuButton, UiText]);
    private readonly _menu = new MenuNavigator();
    private readonly _resetConfirm = new ResetConfirm();
    private readonly _stats = new MenuPage(STATS_PAGE);
    private _actions!: ProjectInputActions;
    private _open = false;
    private _hiddenPanel: Entity = NULL_ENTITY;
    private _shownRevision = NO_REVISION;
    private _shownChoice = NO_CHOICE;
    private _shownTable: RecordTable | undefined;
    private _tableButtonText = NO_NOTE;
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
        const menu = titleMenuOf(this.world), title = this._titles.tryGetSingleton({title: TanksTitle}, INCLUDING_DISABLED)?.title;
        if (!menu.recordsOpen || title === undefined || this.world.resources.get(TanksState).phase !== TanksPhase.Title) {
            menu.recordsOpen = false;
            this.close();
            return;
        }
        if (!this._open) {
            this.open(title.panel);
            return;
        }
        const input = this.world.resources.get(Input);
        if (this._stats.isOpen) this.runStats(input);
        else if (this._resetConfirm.isOpen(this.world)) this._resetConfirm.run(this.world, input, this._actions);
        else if (this._resetConfirm.wasDismissed(this.world)) playMenuSound(this.world, MenuSound.Back);
        else this.runRecords(input);
        if (this._open) this.refresh();
    }

    private open(panel: Entity): void {
        const spawned = spawnMenuPrefab(this.world, this.world.resources.get(TanksConfig).menu.recordsPrefab, RECORDS_PREFAB_FIELD);
        this._menu.bind(spawned.root, spawned.entities, TanksMenuAction.CloseRecords);
        this._open = true;
        this._shownRevision = NO_REVISION;
        this._hiddenPanel = panel;
        if (panel !== NULL_ENTITY && this.world.entityManager.exists(panel)) commandBufferOf(this.world).setEnabledState(panel, HIDDEN);
    }

    private close(): void {
        if (!this._open) return;
        this._stats.close(this.world);
        this._resetConfirm.forget(this.world);
        destroyMenuEntities(this.world, this._menu.spawnedEntities);
        this._menu.unbind();
        if (this.world.entityManager.exists(this._hiddenPanel)) commandBufferOf(this.world).setEnabledState(this._hiddenPanel, SHOWN);
        this._hiddenPanel = NULL_ENTITY;
        this._open = false;
    }

    private runStats(input: Input): void {
        this._stats.run(this.world, input, this._actions);
        if (!this._stats.isOpen) this._menu.focus(this.world, TanksMenuAction.Stats);
    }

    private runRecords(input: Input): void {
        this._resetConfirm.forget(this.world);
        const action = this._menu.chosenAction(this.world, input, this._actions);
        if (input.actionPressed(this._actions.menuBack) || action === TanksMenuAction.CloseRecords) {
            playMenuSound(this.world, MenuSound.Back);
            titleMenuOf(this.world).recordsOpen = false;
            this.close();
            return;
        }
        if (action !== undefined) playChoiceSound(this.world, action);
        if (action === TanksMenuAction.Stats) {
            this._stats.open(this.world, this._menu.root);
            return;
        }
        if (action === TanksMenuAction.ResetProgress) this._resetConfirm.open(this.world);
        if (action === TanksMenuAction.RecordsTable) this.switchTable();
        const step = input.actionPressed(this._actions.navigateLeft) ? PREVIOUS_DIFFICULTY : input.actionPressed(this._actions.navigateRight) ? NEXT_DIFFICULTY : SAME_DIFFICULTY;
        if (step === SAME_DIFFICULTY) return;
        playMenuSound(this.world, MenuSound.Move);
        stepTitleDifficulty(this.world, step);
    }

    private switchTable(): void {
        const menu = titleMenuOf(this.world);
        menu.recordTable = nextRecordTable(menu.recordTable);
    }

    private refresh(): void {
        const progress = tanksProgressOf(this.world), choice = titleMenuOf(this.world).difficulty, table = titleMenuOf(this.world).recordTable;
        if (!this.world.entityManager.exists(this._menu.root) || (progress.revision === this._shownRevision && choice === this._shownChoice && table === this._shownTable)) return;
        this._shownRevision = progress.revision;
        this._shownChoice = choice;
        this._shownTable = table;
        const config = this._config = this.world.resources.get(TanksConfig), hud = config.hud, entities = this._menu.spawnedEntities;
        const difficulty = difficultyAt(config, choice), unlocked = isDifficultyUnlocked(config, progress.unlocks, choice);
        const records = config.records;
        this._table = highScoreTableOf(highScoresOf(progress, table), difficulty.name);
        this._tableKind = table;
        this._stages = config.stages.length;
        showMenuText(this.world, entities, TanksRecordsDifficulty, formatHudText(difficultyFormatOf(records, table), {difficulty: difficulty.name}), unlocked ? hud.textRgb : hud.title.lockedRgb);
        this._tableButtonText = tableButtonOf(records, nextRecordTable(table));
        this._buttons.stream(BUTTON_ROWS).consume(({button, label}) => {
            if (button.action !== TanksMenuAction.RecordsTable || label.text === this._tableButtonText) return Unchanged;
            label.text = this._tableButtonText;
            return undefined;
        });
        const note = !unlocked ? formatHudText(hud.title.lockedFormat, {hint: difficulty.unlock.hint}) : this._table.length === 0 ? config.records.emptyText : NO_NOTE;
        showMenuText(this.world, entities, TanksMenuNote, note, unlocked ? hud.dimTextRgb : hud.title.lockedRgb);
        this._columns.stream(COLUMN_ROWS).consume(({column, label}) => {
            const text = recordsColumnText(this._config.records, column.field, this._table, this._stages, this._tableKind);
            if (label.text === text) return Unchanged;
            label.text = text;
            return undefined;
        });
    }
}
