import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import type {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiFocus, UiInteractable, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleMedal, MarblePhase, MarbleState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {FIRST_LEVEL_INDEX, LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {LevelCell, LevelColumn, LevelDetailText, LevelSelect, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {chosenMenuButton, enabledMenuButtonOf, MenuButtonFinder, MenuStep, navigateMenu, pressedLockedMenuButton} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {isLevelUnlocked, levelRecordAt, marbleProgressOf} from "./progress";
import type {MarbleProgressData} from "./saveDocument";
import {loadMarbleLevel} from "./sceneFlow";

const NO_TEXT = "";
const NO_LEVEL = -1;
const SETTINGS_DETAIL = -2;
const UNNAMED_LEVEL = "";
const SELECT_ROWS = {write: {select: LevelSelect}};
const BUTTON_ROWS = {read: {button: MarbleMenuButton}, write: {label: UiText, interactable: UiInteractable}};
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

function cellTextOf(config: MarbleConfig, progress: MarbleProgressData, cell: Readonly<Pick<LevelCell, "levelIndex" | "column">>): string {
    const texts = config.title;
    if (!isLevelUnlocked(config, progress, cell.levelIndex)) return cell.column === LevelColumn.BestTime ? texts.lockedText : NO_TEXT;
    const record = levelRecordAt(config, progress, cell.levelIndex);
    if (record === undefined) return texts.noRecordText;
    if (cell.column === LevelColumn.BestTime) return formatHudText(texts.timeText, {time: secondsText(record.bestTimeMs)});
    if (cell.column === LevelColumn.FewestFalls) return formatHudText(texts.fallsText, {falls: record.fewestFalls});
    return config.medalNames[record.bestMedal];
}

function cellColorOf(config: MarbleConfig, progress: MarbleProgressData, cell: Readonly<Pick<LevelCell, "levelIndex" | "column">>): TextColor {
    if (!isLevelUnlocked(config, progress, cell.levelIndex)) return config.title.lockedColor;
    if (cell.column !== LevelColumn.BestMedal) return config.title.recordColor;
    return config.medalColors[levelRecordAt(config, progress, cell.levelIndex)?.bestMedal ?? MarbleMedal.None];
}

export class MarbleTitleSystem extends System {
    private readonly _selects = this.createEntityQuery([LevelSelect]);
    private readonly _menuButtons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _levelButtons = this.createEntityQuery([MarbleMenuButton, UiText, UiInteractable]);
    private readonly _cells = this.createEntityQuery([LevelCell, UiText]);
    private readonly _details = this.createEntityQuery([LevelDetailText, UiText]);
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
        if (state.settingsOpen || (state.phase !== MarblePhase.Title && state.phase !== MarblePhase.Starting)) return;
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
        this.showDetail(select.focusPlaced ? NO_LEVEL : this.focusTarget(state));
    }

    private findSelect(): LevelSelect | undefined {
        this._select = undefined;
        this._selects.stream(SELECT_ROWS, WITH_ENTITIES).consume(this.takeSelect);
        return this._select;
    }

    private refreshRows(): void {
        const config = this._config, progress = this._progress;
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

    private showDetail(levelIndexBeforeFocus: number): void {
        const focused = enabledMenuButtonOf(this.world, this.world.resources.getOrCreate(UiFocus).focused);
        const levelIndex = focused?.action === MarbleMenuAction.StartLevel ? focused.levelIndex : levelIndexBeforeFocus;
        const settingsFocused = focused?.action === MarbleMenuAction.OpenSettings;
        const detailKey = settingsFocused ? SETTINGS_DETAIL : levelIndex;
        if (detailKey === this._detailLevel) return;
        this._detailLevel = detailKey;
        const times = this._config.levels[levelIndex]?.medalTimes;
        if (settingsFocused) this._detail = this._config.title.settingsDetailText;
        else this._detail = times === undefined ? NO_TEXT : formatHudText(this._config.title.medalTargetsText, {
            gold: secondsText(times.goldMs),
            silver: secondsText(times.silverMs),
            bronze: secondsText(times.bronzeMs),
        });
        this._details.stream(DETAIL_ROWS).consume(this.showDetailText);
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
