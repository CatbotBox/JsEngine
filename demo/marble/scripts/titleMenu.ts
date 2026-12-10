import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiButton, UiFocus, UiInteractable, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarblePhase, MarbleState, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {FIRST_LEVEL_INDEX, levelNumberText, secondsText} from "./levels";
import {cellColorOf, cellTextOf, gemTotalTextOf} from "./levelCells";
import {levelSetCount, levelSetOf, NO_LEVEL, wrappedSet} from "./levelSets";
import {GemTotalText, LevelCell, LevelDetailText, LevelSelect, LevelSetHeading, LevelSlot, MarbleMenuAction, MarbleMenuButton, NO_SET_CHOSEN} from "./menuComponents";
import {chosenMenuButton, enabledMenuButtonOf, MenuButtonFinder, MenuStep, navigateMenu, pressedLockedMenuButton} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {attractPlaybackOf} from "./attractPlayback";
import {startMarathon} from "./marathon";
import {clearedLevelCount, everyLevelCleared, isLevelUnlocked, marbleProgressOf} from "./progress";
import {FIRST_PLACE} from "./rankedRuns";
import type {MarbleProgressData} from "./saveDocument";
import {loadMarbleLevel} from "./sceneFlow";
import {setHasUnlockedLevel, setLockedTextOf, TitleLevelSets} from "./titleLevelSets";

const NO_TEXT = "";
const SETTINGS_DETAIL = -2;
const RECORDS_DETAIL = -3;
const STATS_DETAIL = -4;
const MARATHON_DETAIL = -5;
const SET_LOCKED_DETAIL = -6;
const NO_STEPS = 0;
const ONE_SET = 1;
const UNNAMED_LEVEL = "";
const SELECT_ROWS = {write: {select: LevelSelect}};
const BUTTON_ROWS = {read: {button: MarbleMenuButton}, write: {label: UiText, interactable: UiInteractable, style: UiButton}};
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
    private readonly _levelButtons = this.createEntityQuery([MarbleMenuButton, UiText, UiInteractable, UiButton]);
    private readonly _styledButtons = this.createEntityQuery([MarbleMenuButton, UiButton]);
    private readonly _cells = this.createEntityQuery([LevelCell, UiText]);
    private readonly _details = this.createEntityQuery([LevelDetailText, UiText]);
    private readonly _gemTotals = this.createEntityQuery([GemTotalText, UiText]);
    private readonly _finder = new MenuButtonFinder(this._menuButtons);
    private readonly _sets = new TitleLevelSets(this.createEntityQuery([LevelSlot, MarbleMenuButton]), this.createEntityQuery([LevelSlot, LevelCell]), this.createEntityQuery([LevelSetHeading, UiText]));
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
        const attract = attractPlaybackOf(this.world);
        if (attract.playing || attract.waking) return;
        if (input.actionPressed(this._actions.quitFromTitle)) {
            this.world.requestQuit();
            return;
        }
        const select = this.findSelect();
        if (select === undefined) return;
        if (select.setIndex === NO_SET_CHOSEN) select.setIndex = levelSetOf(this._config, this.focusTarget(state));
        if (select.shownProgressRevision !== progress.revision || select.shownSetIndex !== select.setIndex) {
            this._sets.show(this._config, select.setIndex);
            this.refreshRows();
            select.shownProgressRevision = progress.revision;
            select.shownSetIndex = select.setIndex;
        }
        if (!select.focusPlaced) select.focusPlaced = this._finder.focus(this.world, MarbleMenuAction.StartLevel, this.focusTarget(state));
        this.runMenu(input, select, state);
        this.showDetail(state, select.focusPlaced ? NO_LEVEL : this.focusTarget(state), select.setIndex);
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
        this._levelButtons.stream(BUTTON_ROWS).consume(({button, label, interactable, style}) => {
            if (button.action !== MarbleMenuAction.StartLevel) return Unchanged;
            const level = config.levels[button.levelIndex];
            label.text = level === undefined ? UNNAMED_LEVEL : formatHudText(config.title.rowText, {number: levelNumberText(config, button.levelIndex), name: level.name});
            interactable.disabled = !isLevelUnlocked(config, progress, button.levelIndex);
            style.disabledBackground = level === undefined ? config.title.blankRowColor : TextColor.DEFAULT;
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

    private runMenu(input: Input, select: LevelSelect, state: MarbleState): void {
        const actions = this._actions;
        const chosen = chosenMenuButton(this.world, input, actions.menuConfirm);
        if (chosen !== undefined) {
            if (chosen.action === MarbleMenuAction.StartLevel && isLevelUnlocked(this._config, this._progress, chosen.levelIndex)) this.startLevel(chosen.levelIndex);
            else if (chosen.action === MarbleMenuAction.StartMarathon) this.startMarathonIfUnlocked();
            return;
        }
        const setSteps = this._sets.stepsRequested(this.world, input, actions);
        if (setSteps !== NO_STEPS && levelSetCount(this._config) > ONE_SET) {
            this.turnSet(select, state, setSteps);
            return;
        }
        if (pressedLockedMenuButton(this.world, input)) playMenuSound(this.world, MenuSound.Denied);
        if (input.actionPressed(actions.navigateDown)) navigateMenu(this.world, this._selectEntity, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp)) navigateMenu(this.world, this._selectEntity, MenuStep.Previous, this._focusOrder);
    }

    private turnSet(select: LevelSelect, state: MarbleState, steps: number): void {
        playMenuSound(this.world, MenuSound.Move);
        select.setIndex = wrappedSet(this._config, select.setIndex + steps);
        select.shownSetIndex = select.setIndex;
        this._sets.show(this._config, select.setIndex);
        this.refreshRows();
        const focus = this.world.resources.getOrCreate(UiFocus), focused = enabledMenuButtonOf(this.world, focus.focused);
        if (focused !== undefined && focused.action !== MarbleMenuAction.StartLevel) return;
        const target = this.levelToFocusIn(select.setIndex, state.levelIndex);
        if (target === NO_LEVEL || !this._finder.focus(this.world, MarbleMenuAction.StartLevel, target)) focus.blur();
    }

    private levelToFocusIn(setIndex: number, preferredLevel: number): number {
        if (levelSetOf(this._config, preferredLevel) === setIndex && isLevelUnlocked(this._config, this._progress, preferredLevel)) return preferredLevel;
        let found = NO_LEVEL;
        for (let index = FIRST_LEVEL_INDEX; index < this._config.levels.length; index++) {
            if (levelSetOf(this._config, index) === setIndex && isLevelUnlocked(this._config, this._progress, index)) found = index;
        }
        return found;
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

    private showDetail(state: MarbleState, levelIndexBeforeFocus: number, setIndex: number): void {
        const focused = enabledMenuButtonOf(this.world, this.world.resources.getOrCreate(UiFocus).focused);
        const levelFocused = focused?.action === MarbleMenuAction.StartLevel;
        if (levelFocused) state.levelIndex = focused.levelIndex;
        const levelIndex = levelFocused ? focused.levelIndex : levelIndexBeforeFocus;
        const setLocked = focused === undefined && !setHasUnlockedLevel(this._config, this._progress, setIndex);
        const detailKey = setLocked ? SET_LOCKED_DETAIL : this.detailKeyOf(focused?.action, levelIndex);
        if (detailKey === this._detailLevel) return;
        this._detailLevel = detailKey;
        this._detail = setLocked ? setLockedTextOf(this._config, setIndex) : this.detailTextOf(detailKey, levelIndex);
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
