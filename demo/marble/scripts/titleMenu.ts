import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiButton, UiFocus, UiInteractable, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarblePhase, MarbleState, TitleLanding, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {FIRST_LEVEL_INDEX, LEVEL_NUMBER_OFFSET, levelNumberText, secondsText} from "./levels";
import {cellColorOf, cellTextOf, gemTotalTextOf} from "./levelCells";
import {levelSetCount, levelSetOf, NO_LEVEL, wrappedSet} from "./levelSets";
import {CompleteParts} from "./completeParts";
import {FrontDetailText, GemTotalText, LevelCell, LevelDetailText, LevelSelect, LevelSetHeading, LevelSlot, MarbleMenuAction, MarbleMenuButton, NO_SET_CHOSEN, ShownWhenComplete, TitlePage, TitlePageBody} from "./menuComponents";
import {backPressed, chosenMenuButton, enabledMenuButtonOf, MenuButtonFinder, MenuStep, navigateMenu, pressedLockedMenuButton} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {attractPlaybackOf} from "./attractPlayback";
import {startMarathon} from "./marathon";
import {clearedLevelCount, everyLevelCleared, gemCountTotal, isLevelUnlocked, marbleProgressOf, mostGemsTotal} from "./progress";
import {FIRST_PLACE} from "./rankedRuns";
import type {MarbleProgressData} from "./saveDocument";
import {loadMarbleLevel} from "./sceneFlow";
import {setHasUnlockedLevel, setLockedTextOf, TitleLevelSets} from "./titleLevelSets";

const NO_TEXT = "";
const NO_DETAIL = "";
const SET_LOCKED_DETAIL = "setLocked";
const NO_STEPS = 0;
const NO_CLEARS = 0;
const ONE_SET = 1;
const ANY_LEVEL = -1;
const UNNAMED_LEVEL = "";
const SHOWN = true;
const HIDDEN = false;
const SELECT_ROWS = {write: {select: LevelSelect}};
const PAGE_ROWS = {read: {body: TitlePageBody}};
const BUTTON_ROWS = {read: {button: MarbleMenuButton}, write: {label: UiText, interactable: UiInteractable, style: UiButton}};
const CELL_ROWS = {read: {cell: LevelCell}, write: {label: UiText}};
const DETAIL_ROWS = {write: {label: UiText}};
const WITH_ENTITIES = {includeEntity: true} as const;
const WITH_DISABLED_ENTITIES = {includeDisabled: true, includeEntity: true} as const;

interface ButtonRow {
    readonly button: Readonly<Pick<MarbleMenuButton, "action" | "levelIndex">>;
    readonly label: UiText;
    readonly interactable: UiInteractable;
    readonly style: UiButton;
}

function highestUnlockedLevel(config: MarbleConfig, progress: MarbleProgressData): number {
    let highest = FIRST_LEVEL_INDEX;
    for (let index = FIRST_LEVEL_INDEX; index < config.levels.length; index++) {
        if (isLevelUnlocked(config, progress, index)) highest = index;
    }
    return highest;
}

export class MarbleTitleSystem extends System {
    private readonly _selects = this.createEntityQuery([LevelSelect]);
    private readonly _pages = this.createEntityQuery([TitlePageBody]);
    private readonly _menuButtons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _styledButtons = this.createEntityQuery([MarbleMenuButton, UiText, UiInteractable, UiButton]);
    private readonly _cells = this.createEntityQuery([LevelCell, UiText]);
    private readonly _levelDetails = this.createEntityQuery([LevelDetailText, UiText]);
    private readonly _frontDetails = this.createEntityQuery([FrontDetailText, UiText]);
    private readonly _gemTotals = this.createEntityQuery([GemTotalText, UiText]);
    private readonly _finder = new MenuButtonFinder(this._menuButtons);
    private readonly _sets = new TitleLevelSets(this.createEntityQuery([LevelSlot, MarbleMenuButton]), this.createEntityQuery([LevelSlot, LevelCell]), this.createEntityQuery([LevelSetHeading, UiText]));
    private readonly _completeParts = new CompleteParts(this.createEntityQuery([ShownWhenComplete]));
    private readonly _focusOrder: Entity[] = [];
    private readonly _pagesToShow: Entity[] = [];
    private readonly _pagesToHide: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _select: LevelSelect | undefined;
    private _selectEntity: Entity = NULL_ENTITY;
    private _page: TitlePage = TitlePage.Front;
    private _focusAction: MarbleMenuAction = MarbleMenuAction.Play;
    private _focusLevel = ANY_LEVEL;
    private _detailAction: string = NO_DETAIL;
    private _detailLevel = NO_LEVEL;
    private _detail = NO_TEXT;
    private _playLabel = NO_TEXT;
    private _marathonColor: TextColor = TextColor.DEFAULT;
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
        const select = this.findSelect();
        if (select === undefined) return;
        if (select.setIndex === NO_SET_CHOSEN) select.setIndex = levelSetOf(this._config, this.focusTarget(state));
        if (!select.pageChosen) this.land(select, state);
        if (select.shownProgressRevision !== progress.revision || select.shownSetIndex !== select.setIndex) this.showSet(select, progress.revision);
        if (!select.focusPlaced) select.focusPlaced = this.placeFocus();
        if (this.leftPage(input, select)) return;
        this.runMenu(input, select, state, progress.revision);
        this.showDetail(select, state);
    }

    private findSelect(): LevelSelect | undefined {
        this._select = undefined;
        this._selects.stream(SELECT_ROWS, WITH_ENTITIES).consume(this.takeSelect);
        return this._select;
    }

    private land(select: LevelSelect, state: MarbleState): void {
        select.pageChosen = true;
        switch (state.titleLanding) {
            case TitleLanding.Front:
                this.showPage(select, TitlePage.Front, MarbleMenuAction.Play, ANY_LEVEL);
                return;
            case TitleLanding.Levels:
                this.showPage(select, TitlePage.Levels, MarbleMenuAction.StartLevel, this.focusTarget(state));
                return;
            case TitleLanding.Marathon:
                this.showPage(select, TitlePage.Front, MarbleMenuAction.StartMarathon, ANY_LEVEL);
                return;
        }
    }

    private showPage(select: LevelSelect, page: TitlePage, focusAction: MarbleMenuAction, focusLevel: number): void {
        select.page = page;
        select.focusPlaced = false;
        this._page = page;
        this._focusAction = focusAction;
        this._focusLevel = focusLevel;
        this._detailAction = NO_DETAIL;
        this._pagesToShow.length = 0;
        this._pagesToHide.length = 0;
        this._pages.stream(PAGE_ROWS, WITH_DISABLED_ENTITIES).consume(this.sortPage);
        const entityManager = this.entityManager;
        for (const entity of this._pagesToShow) entityManager.setEnabledState(entity, SHOWN);
        for (const entity of this._pagesToHide) entityManager.setEnabledState(entity, HIDDEN);
        this.world.resources.getOrCreate(UiFocus).blur();
    }

    private placeFocus(): boolean {
        const button = this._finder.entityOf(this._focusAction, this._focusLevel);
        if (enabledMenuButtonOf(this.world, button) === undefined) return false;
        this.world.resources.getOrCreate(UiFocus).focus(button);
        return true;
    }

    private showSet(select: LevelSelect, revision: number): void {
        this._sets.show(this.entityManager, this._config, select.setIndex);
        this._completeParts.show(this.entityManager, everyLevelCleared(this._config, this._progress));
        this.refreshRows();
        select.shownProgressRevision = revision;
        select.shownSetIndex = select.setIndex;
    }

    private refreshRows(): void {
        const config = this._config, progress = this._progress;
        this._marathonColor = everyLevelCleared(config, progress) ? config.title.buttonColor : config.title.lockedColor;
        this._playLabel = clearedLevelCount(config, progress) > NO_CLEARS ? config.title.continueLabel : config.title.playLabel;
        this._styledButtons.stream(BUTTON_ROWS).consume(this.styleButton);
        this._cells.stream(CELL_ROWS).consume(({cell, label}) => {
            label.text = cellTextOf(config, progress, cell);
            label.foreground = cellColorOf(config, progress, cell);
        });
        const gemTotal = gemTotalTextOf(config, progress);
        this._gemTotals.stream(DETAIL_ROWS).consume(({label}) => {
            label.text = gemTotal;
        });
        this._detailAction = NO_DETAIL;
    }

    private focusTarget(state: MarbleState): number {
        return isLevelUnlocked(this._config, this._progress, state.levelIndex) ? state.levelIndex : highestUnlockedLevel(this._config, this._progress);
    }

    private leftPage(input: Input, select: LevelSelect): boolean {
        const actions = this._actions;
        if (select.page === TitlePage.Levels) {
            if (!backPressed(input, actions)) return false;
            this.closeLevels(select);
            return true;
        }
        if (!input.actionPressed(actions.quitFromTitle)) return false;
        this.world.requestQuit();
        return true;
    }

    private runMenu(input: Input, select: LevelSelect, state: MarbleState, revision: number): void {
        const actions = this._actions;
        if (select.page === TitlePage.Levels) input.claimTap();
        const chosen = chosenMenuButton(this.world, input, actions.menuConfirm);
        if (chosen !== undefined) {
            this.choose(chosen, select, state, revision);
            return;
        }
        if (select.page === TitlePage.Levels) {
            const setSteps = this._sets.stepsRequested(this.world, input, actions);
            if (setSteps !== NO_STEPS && levelSetCount(this._config) > ONE_SET) {
                this.turnSet(select, state, setSteps, revision);
                return;
            }
        }
        if (pressedLockedMenuButton(this.world, input)) playMenuSound(this.world, MenuSound.Denied);
        if (input.actionPressed(actions.navigateDown)) navigateMenu(this.world, this._selectEntity, MenuStep.Next, this._focusOrder);
        else if (input.actionPressed(actions.navigateUp)) navigateMenu(this.world, this._selectEntity, MenuStep.Previous, this._focusOrder);
    }

    private choose(chosen: MarbleMenuButton, select: LevelSelect, state: MarbleState, revision: number): void {
        switch (chosen.action) {
            case MarbleMenuAction.Play:
                this.startLevel(this.focusTarget(state));
                return;
            case MarbleMenuAction.OpenLevels:
                this.openLevels(select, state, revision);
                return;
            case MarbleMenuAction.CloseLevels:
                this.closeLevels(select);
                return;
            case MarbleMenuAction.StartLevel:
                if (isLevelUnlocked(this._config, this._progress, chosen.levelIndex)) this.startLevel(chosen.levelIndex);
                return;
            case MarbleMenuAction.StartMarathon:
                this.startMarathonIfUnlocked();
                return;
        }
    }

    private openLevels(select: LevelSelect, state: MarbleState, revision: number): void {
        playMenuSound(this.world, MenuSound.Confirm);
        const target = this.focusTarget(state);
        select.setIndex = levelSetOf(this._config, target);
        this.showPage(select, TitlePage.Levels, MarbleMenuAction.StartLevel, target);
        this.showSet(select, revision);
        select.focusPlaced = this.placeFocus();
    }

    private closeLevels(select: LevelSelect): void {
        playMenuSound(this.world, MenuSound.Back);
        this.showPage(select, TitlePage.Front, MarbleMenuAction.OpenLevels, ANY_LEVEL);
        select.focusPlaced = this.placeFocus();
    }

    private turnSet(select: LevelSelect, state: MarbleState, steps: number, revision: number): void {
        playMenuSound(this.world, MenuSound.Move);
        select.setIndex = wrappedSet(this._config, select.setIndex + steps);
        this.showSet(select, revision);
        const focus = this.world.resources.getOrCreate(UiFocus), focused = enabledMenuButtonOf(this.world, focus.focused);
        if (focused !== undefined && focused.action !== MarbleMenuAction.StartLevel) return;
        const target = this.levelToFocusIn(select.setIndex, state.levelIndex);
        focus.blur();
        if (target === NO_LEVEL) return;
        this._focusAction = MarbleMenuAction.StartLevel;
        this._focusLevel = target;
        select.focusPlaced = this.placeFocus();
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

    private showDetail(select: LevelSelect, state: MarbleState): void {
        const focused = enabledMenuButtonOf(this.world, this.world.resources.getOrCreate(UiFocus).focused);
        if (select.page === TitlePage.Levels) this.showLevelsDetail(focused, select, state);
        else this.showFrontDetail(focused, state);
    }

    private showFrontDetail(focusedOrNone: MarbleMenuButton | undefined, state: MarbleState): void {
        const action = focusedOrNone?.action ?? MarbleMenuAction.Play;
        const levelIndex = action === MarbleMenuAction.Play ? this.focusTarget(state) : NO_LEVEL;
        if (!this.detailChanged(action, levelIndex)) return;
        this._detail = this.frontDetailTextOf(action, levelIndex);
        this._frontDetails.stream(DETAIL_ROWS).consume(this.showDetailText);
    }

    private showLevelsDetail(focusedOrNone: MarbleMenuButton | undefined, select: LevelSelect, state: MarbleState): void {
        const levelFocused = focusedOrNone?.action === MarbleMenuAction.StartLevel;
        if (levelFocused) state.levelIndex = focusedOrNone.levelIndex;
        const setLocked = !levelFocused && !setHasUnlockedLevel(this._config, this._progress, select.setIndex);
        const action = setLocked ? SET_LOCKED_DETAIL : focusedOrNone?.action ?? NO_DETAIL;
        const levelIndex = levelFocused ? focusedOrNone.levelIndex : select.setIndex;
        if (!this.detailChanged(action, levelIndex)) return;
        this._detail = setLocked ? setLockedTextOf(this._config, select.setIndex) : this.levelsDetailTextOf(action, levelIndex);
        this._levelDetails.stream(DETAIL_ROWS).consume(this.showDetailText);
    }

    private detailChanged(action: string, levelIndex: number): boolean {
        if (action === this._detailAction && levelIndex === this._detailLevel) return false;
        this._detailAction = action;
        this._detailLevel = levelIndex;
        return true;
    }

    private frontDetailTextOf(action: MarbleMenuAction, levelIndex: number): string {
        const config = this._config, progress = this._progress, title = config.title;
        switch (action) {
            case MarbleMenuAction.Play:
                return formatHudText(title.playDetailText, {number: levelIndex + LEVEL_NUMBER_OFFSET, name: config.levels[levelIndex]?.name ?? UNNAMED_LEVEL});
            case MarbleMenuAction.OpenLevels:
                return formatHudText(title.levelsDetailText, {cleared: clearedLevelCount(config, progress), count: config.levels.length, gems: mostGemsTotal(config, progress), total: gemCountTotal(config)});
            case MarbleMenuAction.StartMarathon:
                return this.marathonDetailText();
            case MarbleMenuAction.OpenRecords:
                return title.recordsDetailText;
            case MarbleMenuAction.OpenStats:
                return title.statsDetailText;
            case MarbleMenuAction.OpenSettings:
                return title.settingsDetailText;
            case MarbleMenuAction.OpenEnding:
                return title.creditsDetailText;
            default:
                return NO_TEXT;
        }
    }

    private levelsDetailTextOf(action: string, levelIndex: number): string {
        const title = this._config.title;
        if (action === MarbleMenuAction.CloseLevels) return title.backDetailText;
        const times = action === MarbleMenuAction.StartLevel ? this._config.levels[levelIndex]?.medalTimes : undefined;
        if (times === undefined) return NO_TEXT;
        return formatHudText(title.medalTargetsText, {gold: secondsText(times.goldMs), silver: secondsText(times.silverMs), bronze: secondsText(times.bronzeMs)});
    }

    private readonly takeSelect = ({entity, select}: {entity: Entity; select: LevelSelect}): typeof Unchanged => {
        this._select = select;
        this._selectEntity = entity;
        return Unchanged;
    };

    private readonly sortPage = ({entity, body}: {entity: Entity; body: Readonly<Pick<TitlePageBody, "page">>}): void => {
        const shown = body.page === this._page;
        if (this.entityManager.isEnabled(entity) === shown) return;
        if (shown) this._pagesToShow.push(entity);
        else this._pagesToHide.push(entity);
    };

    private readonly styleButton = ({button, label, interactable, style}: ButtonRow): typeof Unchanged | undefined => {
        const config = this._config;
        switch (button.action) {
            case MarbleMenuAction.StartLevel: {
                const level = config.levels[button.levelIndex];
                label.text = level === undefined ? UNNAMED_LEVEL : formatHudText(config.title.rowText, {number: levelNumberText(config, button.levelIndex), name: level.name});
                interactable.disabled = !isLevelUnlocked(config, this._progress, button.levelIndex);
                return undefined;
            }
            case MarbleMenuAction.Play:
                if (label.text === this._playLabel) return Unchanged;
                label.text = this._playLabel;
                return undefined;
            case MarbleMenuAction.StartMarathon:
                if (style.foreground === this._marathonColor) return Unchanged;
                style.foreground = this._marathonColor;
                return undefined;
            default:
                return Unchanged;
        }
    };

    private readonly showDetailText = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._detail) return Unchanged;
        label.text = this._detail;
        return undefined;
    };
}
