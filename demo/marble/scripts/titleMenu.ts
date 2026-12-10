import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {formatHudText, UiButton, UiFocus, UiInteractable, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarblePhase, MarbleState, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {FIRST_LEVEL_INDEX, LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {cellColorOf, cellTextOf, gemTotalTextOf} from "./levelCells";
import {GemTotalText, LevelCell, LevelDetailText, LevelSelect, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {chosenMenuButton, enabledMenuButtonOf, MenuButtonFinder, MenuStep, navigateMenu, pressedLockedMenuButton} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {startMarathon} from "./marathon";
import {clearedLevelCount, everyLevelCleared, isLevelUnlocked, marbleProgressOf} from "./progress";
import {FIRST_PLACE} from "./rankedRuns";
import type {MarbleProgressData} from "./saveDocument";
import {loadMarbleLevel} from "./sceneFlow";

const NO_TEXT = "";
const NO_LEVEL = -1;
const SETTINGS_DETAIL = -2;
const RECORDS_DETAIL = -3;
const STATS_DETAIL = -4;
const MARATHON_DETAIL = -5;
const UNNAMED_LEVEL = "";
const SELECT_ROWS = {write: {select: LevelSelect}};
const BUTTON_ROWS = {read: {button: MarbleMenuButton}, write: {label: UiText, interactable: UiInteractable}};
const STYLED_BUTTON_ROWS = {read: {button: MarbleMenuButton}, write: {style: UiButton}};
const CELL_ROWS = {read: {cell: LevelCell}, write: {label: UiText}};
const DETAIL_ROWS = {write: {label: UiText}};
const WITH_ENTITIES = {includeEntity: true} as const;

function highestUnlockedLevel(config: MarbleConfig, progress: MarbleProgressData): number {
    let highest = FIRST_LEVEL_INDEX;
    for (let index = FIRST_LEVEL_INDEX; index < config.levels.length; index++) {
        if (isLevelUnlocked(config, progress, index)) highest = index;
    }
    return highest;
}

export class MarbleTitleSystem extends System {
    private readonly _selects = this.createEntityQuery([LevelSelect]);
    private readonly _menuButtons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _levelButtons = this.createEntityQuery([MarbleMenuButton, UiText, UiInteractable]);
    private readonly _styledButtons = this.createEntityQuery([MarbleMenuButton, UiButton]);
    private readonly _cells = this.createEntityQuery([LevelCell, UiText]);
    private readonly _details = this.createEntityQuery([LevelDetailText, UiText]);
    private readonly _gemTotals = this.createEntityQuery([GemTotalText, UiText]);
    private readonly _finder = new MenuButtonFinder(this._menuButtons);
    private readonly _focusOrder: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _select: LevelSelect | undefined;
    private _selectEntity: Entity = NULL_ENTITY;
    private _detailLevel = NO_LEVEL;
    private _detail = NO_TEXT;
    private _config!: MarbleConfig;
    private _progress!: MarbleProgressData;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireAnyForUpdate(this._selects);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), input = this.world.resources.get(Input), progress = marbleProgressOf(this.world);
        if (state.settingsOpen || state.titlePanel !== TitlePanel.None || (state.phase !== MarblePhase.Title && state.phase !== MarblePhase.Starting)) return;
        this._config = this.world.resources.get(MarbleConfig);
        this._progress = progress.data;
        if (state.phase === MarblePhase.Starting) {
            state.phase = MarblePhase.Title;
            state.levelIndex = highestUnlockedLevel(this._config, progress.data);
        }
        if (input.actionPressed(this._actions.quitFromTitle)) {
            this.world.requestQuit();
            return;
        }
        const select = this.findSelect();
        if (select === undefined) return;
        if (select.shownProgressRevision !== progress.revision) {
            this.refreshRows();
            select.shownProgressRevision = progress.revision;
        }
        if (!select.focusPlaced) select.focusPlaced = this._finder.focus(this.world, MarbleMenuAction.StartLevel, this.focusTarget(state));
        this.runMenu(input);
        this.showDetail(state, select.focusPlaced ? NO_LEVEL : this.focusTarget(state));
    }

    private findSelect(): LevelSelect | undefined {
        this._select = undefined;
        this._selects.stream(SELECT_ROWS, WITH_ENTITIES).consume(this.takeSelect);
        return this._select;
    }

    private refreshRows(): void {
        const config = this._config, progress = this._progress;
        const marathonColor = everyLevelCleared(config, progress) ? config.title.buttonColor : config.title.lockedColor;
        this._styledButtons.stream(STYLED_BUTTON_ROWS).consume(({button, style}) => {
            if (button.action !== MarbleMenuAction.StartMarathon) return Unchanged;
            style.foreground = marathonColor;
        });
        this._levelButtons.stream(BUTTON_ROWS).consume(({button, label, interactable}) => {
            if (button.action !== MarbleMenuAction.StartLevel) return Unchanged;
            const name = config.levels[button.levelIndex]?.name ?? UNNAMED_LEVEL;
            label.text = formatHudText(config.title.rowText, {number: button.levelIndex + LEVEL_NUMBER_OFFSET, name});
            interactable.disabled = !isLevelUnlocked(config, progress, button.levelIndex);
        });
        this._cells.stream(CELL_ROWS).consume(({cell, label}) => {
            label.text = cellTextOf(config, progress, cell);
            label.foreground = cellColorOf(config, progress, cell);
        });
        const gemTotal = gemTotalTextOf(config, progress);
        this._gemTotals.stream(DETAIL_ROWS).consume(({label}) => {
            label.text = gemTotal;
        });
        this._detailLevel = NO_LEVEL;
    }

    private focusTarget(state: MarbleState): number {
        return isLevelUnlocked(this._config, this._progress, state.levelIndex) ? state.levelIndex : highestUnlockedLevel(this._config, this._progress);
    }

    private runMenu(input: Input): void {
        const actions = this._actions;
        const chosen = chosenMenuButton(this.world, input, actions.menuConfirm);
        if (chosen !== undefined) {
            if (chosen.action === MarbleMenuAction.StartLevel && isLevelUnlocked(this._config, this._progress, chosen.levelIndex)) this.startLevel(chosen.levelIndex);
            else if (chosen.action === MarbleMenuAction.StartMarathon) this.startMarathonIfUnlocked();
            return;
        }
        if (pressedLockedMenuButton(this.world, input)) playMenuSound(this.world, MenuSound.Denied);
        if (input.actionPressed(actions.navigateDown)) navigateMenu(this.world, this._selectEntity, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp)) navigateMenu(this.world, this._selectEntity, MenuStep.Previous, this._focusOrder);
    }

    private startLevel(levelIndex: number): void {
        playMenuSound(this.world, MenuSound.Confirm);
        loadMarbleLevel(this.world, levelIndex);
    }

    private startMarathonIfUnlocked(): void {
        if (!everyLevelCleared(this._config, this._progress)) {
            playMenuSound(this.world, MenuSound.Denied);
            return;
        }
        playMenuSound(this.world, MenuSound.Confirm);
        startMarathon(this.world);
    }

    private marathonDetailText(): string {
        const config = this._config, progress = this._progress, texts = config.marathon.texts, count = config.levels.length;
        if (!everyLevelCleared(config, progress)) return formatHudText(texts.lockedDetailText, {cleared: clearedLevelCount(config, progress), count});
        const best = progress.marathonRuns[FIRST_PLACE];
        return best === undefined ? formatHudText(texts.detailText, {count}) : formatHudText(texts.bestDetailText, {count, time: secondsText(best.timeMs)});
    }

    private showDetail(state: MarbleState, levelIndexBeforeFocus: number): void {
        const focused = enabledMenuButtonOf(this.world, this.world.resources.getOrCreate(UiFocus).focused);
        const levelFocused = focused?.action === MarbleMenuAction.StartLevel;
        if (levelFocused) state.levelIndex = focused.levelIndex;
        const levelIndex = levelFocused ? focused.levelIndex : levelIndexBeforeFocus;
        const detailKey = this.detailKeyOf(focused?.action, levelIndex);
        if (detailKey === this._detailLevel) return;
        this._detailLevel = detailKey;
        this._detail = this.detailTextOf(detailKey, levelIndex);
        this._details.stream(DETAIL_ROWS).consume(this.showDetailText);
    }

    private detailKeyOf(focusedActionOrNone: MarbleMenuAction | undefined, levelIndex: number): number {
        switch (focusedActionOrNone) {
            case MarbleMenuAction.OpenSettings:
                return SETTINGS_DETAIL;
            case MarbleMenuAction.OpenRecords:
                return RECORDS_DETAIL;
            case MarbleMenuAction.OpenStats:
                return STATS_DETAIL;
            case MarbleMenuAction.StartMarathon:
                return MARATHON_DETAIL;
            default:
                return levelIndex;
        }
    }

    private detailTextOf(detailKey: number, levelIndex: number): string {
        const title = this._config.title;
        switch (detailKey) {
            case SETTINGS_DETAIL:
                return title.settingsDetailText;
            case RECORDS_DETAIL:
                return title.recordsDetailText;
            case STATS_DETAIL:
                return title.statsDetailText;
            case MARATHON_DETAIL:
                return this.marathonDetailText();
        }
        const times = this._config.levels[levelIndex]?.medalTimes;
        if (times === undefined) return NO_TEXT;
        return formatHudText(title.medalTargetsText, {gold: secondsText(times.goldMs), silver: secondsText(times.silverMs), bronze: secondsText(times.bronzeMs)});
    }

    private readonly takeSelect = ({entity, select}: {entity: Entity; select: LevelSelect}): typeof Unchanged => {
        this._select = select;
        this._selectEntity = entity;
        return Unchanged;
    };

    private readonly showDetailText = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._detail) return Unchanged;
        label.text = this._detail;
        return undefined;
    };
}
