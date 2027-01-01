import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input} from "@jsengine/engine/input";
import {TextColor} from "@jsengine/engine/rendering";
import {formatHudText, UiButton, UiFocus, UiInteractable, UiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarblePhase, MarbleState, TitleLanding, TitlePanel} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {FIRST_LEVEL_INDEX, LEVEL_NUMBER_OFFSET, levelNumberText, secondsText} from "./levels";
import {cellColorOf, cellTextOf, gemTotalTextOf} from "./levelCells";
import {levelSetCount, levelSetOf, NO_LEVEL, wrappedSet} from "./levelSets";
import {FrontDetailText, GemTotalText, LevelCell, LevelDetailText, LevelSelect, LevelSetHeading, LevelSlot, MarbleMenuAction, MarbleMenuButton, NO_SET_CHOSEN, ShownWhenComplete, TitlePage, TitlePageBody} from "./menuComponents";
import {attractPlaybackOf} from "./attractPlayback";
import {anyMarathonOpen, firstMarathonLockText} from "./marathonCourses";
import {clearedLevelCount, everyLevelCleared, gemCountTotal, isLevelUnlocked, marbleProgressOf, mostGemsTotal} from "./progress";
import type {MarbleProgressData} from "./saveDocument";
import {loadMarbleLevel} from "./sceneFlow";
import {setLockedTextOf, TitleLevelSets} from "./titleLevelSets";
import {setHasUnlockedLevel} from "./unlockedSets";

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

export function closeTitlePanel(state: MarbleState, panel: TitlePanel, menu: GameMenu<MarbleMenuButton>): void {
    menu.close();
    if (state.titlePanel === panel) state.titlePanel = TitlePanel.None;
}

export class MarbleTitleSystem extends System {
    private readonly _selects = this.createEntityQuery([LevelSelect]);
    private readonly _pages = this.createEntityQuery([TitlePageBody]);
    private readonly _styledButtons = this.createEntityQuery([MarbleMenuButton, UiText, UiInteractable, UiButton]);
    private readonly _cells = this.createEntityQuery([LevelCell, UiText]);
    private readonly _levelDetails = this.createEntityQuery([LevelDetailText, UiText]);
    private readonly _frontDetails = this.createEntityQuery([FrontDetailText, UiText]);
    private readonly _gemTotals = this.createEntityQuery([GemTotalText, UiText]);
    private readonly _menu = new GameMenu(this, MarbleMenuButton);
    private readonly _sets = new TitleLevelSets(this.createEntityQuery([LevelSlot, MarbleMenuButton]), this.createEntityQuery([LevelSlot, LevelCell]), this.createEntityQuery([LevelSetHeading, UiText]));
    private readonly _completeParts = this.createEntityQuery([ShownWhenComplete]);
    private readonly _pagesToShow: Entity[] = [];
    private readonly _pagesToHide: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _select: LevelSelect | undefined;
    private _selectEntity: Entity = NULL_ENTITY;
    private _landedOn: Entity = NULL_ENTITY;
    private _page: TitlePage = TitlePage.Front;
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
        this._menu.adopt(this._selectEntity);
        if (select.setIndex === NO_SET_CHOSEN) select.setIndex = levelSetOf(this._config, this.focusTarget(state));
        if (this._landedOn !== this._selectEntity) this.land(select, state);
        if (select.shownProgressRevision !== progress.revision || select.shownSetIndex !== select.setIndex) this.showSet(select, progress.revision);
        if (this.quits(input, select)) return;
        this.runMenu(select, state, progress.revision);
        this.showDetail(select, state);
    }

    private findSelect(): LevelSelect | undefined {
        this._select = undefined;
        this._selects.stream(SELECT_ROWS, WITH_ENTITIES).consume(this.takeSelect);
        return this._select;
    }

    private land(select: LevelSelect, state: MarbleState): void {
        const landing: TitleLanding = select.pageChosen ? select.page : state.titleLanding;
        this._landedOn = this._selectEntity;
        select.pageChosen = true;
        switch (landing) {
            case TitleLanding.Front:
                this.showPage(select, TitlePage.Front, MarbleMenuAction.Play, ANY_LEVEL);
                return;
            case TitleLanding.Levels:
                this.showPage(select, TitlePage.Levels, MarbleMenuAction.StartLevel, this.focusTarget(state));
                return;
            case TitleLanding.Marathon:
                this.showPage(select, TitlePage.Front, MarbleMenuAction.OpenMarathons, ANY_LEVEL);
                return;
        }
    }

    private showPage(select: LevelSelect, page: TitlePage, focusAction: MarbleMenuAction, focusLevel: number): void {
        select.page = page;
        this._page = page;
        this._detailAction = NO_DETAIL;
        this._pagesToShow.length = 0;
        this._pagesToHide.length = 0;
        this._pages.stream(PAGE_ROWS, WITH_DISABLED_ENTITIES).consume(this.sortPage);
        const entityManager = this.entityManager;
        for (const entity of this._pagesToShow) entityManager.setEnabledState(entity, SHOWN);
        for (const entity of this._pagesToHide) entityManager.setEnabledState(entity, HIDDEN);
        this.world.resources.getOrCreate(UiFocus).blur();
        this.focus(focusAction, focusLevel);
    }

    private focus(action: MarbleMenuAction, levelIndex: number): void {
        this._menu.focus(button => button.action === action && (levelIndex === ANY_LEVEL || button.levelIndex === levelIndex));
    }

    private showSet(select: LevelSelect, revision: number): void {
        this._sets.show(this.entityManager, this._config, select.setIndex);
        this.entityManager.setEnabledStateForQuery(this._completeParts, everyLevelCleared(this._config, this._progress));
        this.refreshRows();
        select.shownProgressRevision = revision;
        select.shownSetIndex = select.setIndex;
    }

    private refreshRows(): void {
        const config = this._config, progress = this._progress;
        this._marathonColor = anyMarathonOpen(config, progress) ? config.title.buttonColor : config.title.lockedColor;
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

    private quits(input: Input, select: LevelSelect): boolean {
        if (select.page === TitlePage.Levels || !input.actionPressed(this._actions.quitFromTitle)) return false;
        quitWhereOffered(this.world);
        return true;
    }

    private runMenu(select: LevelSelect, state: MarbleState, revision: number): void {
        const onLevels = select.page === TitlePage.Levels;
        const chosen = this._menu.run(onLevels ? MarbleMenuAction.CloseLevels : undefined);
        if (chosen !== undefined) {
            this.choose(chosen, select, state, revision);
            return;
        }
        const setSteps = onLevels ? this._sets.stepsRequested(this.world, this._actions) : NO_STEPS;
        if (setSteps !== NO_STEPS && levelSetCount(this._config) > ONE_SET) this.turnSet(select, state, setSteps, revision);
    }

    private choose(chosen: MarbleMenuAction, select: LevelSelect, state: MarbleState, revision: number): void {
        switch (chosen) {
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
                this.startLevel(this.entityManager.getComponent<MarbleMenuButton>(this._menu.chosen, MarbleMenuButton)?.levelIndex ?? this.focusTarget(state));
                return;
            case MarbleMenuAction.OpenMarathons:
                this.openMarathons(state);
                return;
            case MarbleMenuAction.OpenRecords:
                state.titlePanel = TitlePanel.Records;
                return;
            case MarbleMenuAction.OpenStats:
                state.titlePanel = TitlePanel.Stats;
                return;
            case MarbleMenuAction.OpenEnding:
                state.titlePanel = TitlePanel.Ending;
                return;
            case MarbleMenuAction.OpenSettings:
                state.settingsOpen = true;
                return;
        }
    }

    private openMarathons(state: MarbleState): void {
        const open = anyMarathonOpen(this._config, this._progress);
        if (open) state.titlePanel = TitlePanel.Marathons;
        cueMenu(this.world, open ? MenuCue.Confirm : MenuCue.Denied);
    }

    private openLevels(select: LevelSelect, state: MarbleState, revision: number): void {
        const target = this.focusTarget(state);
        select.setIndex = levelSetOf(this._config, target);
        this.showPage(select, TitlePage.Levels, MarbleMenuAction.StartLevel, target);
        this.showSet(select, revision);
    }

    private closeLevels(select: LevelSelect): void {
        this.showPage(select, TitlePage.Front, MarbleMenuAction.OpenLevels, ANY_LEVEL);
    }

    private turnSet(select: LevelSelect, state: MarbleState, steps: number, revision: number): void {
        cueMenu(this.world, MenuCue.Move);
        select.setIndex = wrappedSet(this._config, select.setIndex + steps);
        this.showSet(select, revision);
        const focused = this._menu.focusedAction();
        if (focused !== undefined && focused !== MarbleMenuAction.StartLevel) return;
        const target = this.levelToFocusIn(select.setIndex, state.levelIndex);
        this.world.resources.getOrCreate(UiFocus).blur();
        if (target !== NO_LEVEL) this.focus(MarbleMenuAction.StartLevel, target);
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
        loadMarbleLevel(this.world, levelIndex);
    }

    private marathonDetailText(): string {
        const config = this._config, progress = this._progress;
        return anyMarathonOpen(config, progress) ? formatHudText(config.marathon.texts.detailText, {count: config.levels.length}) : firstMarathonLockText(config, progress);
    }

    private showDetail(select: LevelSelect, state: MarbleState): void {
        const focused = this._menu.focusedButton();
        if (select.page === TitlePage.Levels) this.showLevelsDetail(focused, select, state);
        else this.showFrontDetail(focused, state);
    }

    private showFrontDetail(focusedOrNone: Readonly<MarbleMenuButton> | undefined, state: MarbleState): void {
        const action = focusedOrNone?.action ?? MarbleMenuAction.Play;
        const levelIndex = action === MarbleMenuAction.Play ? this.focusTarget(state) : NO_LEVEL;
        if (!this.detailChanged(action, levelIndex)) return;
        this._detail = this.frontDetailTextOf(action, levelIndex);
        this._frontDetails.stream(DETAIL_ROWS).consume(this.showDetailText);
    }

    private showLevelsDetail(focusedOrNone: Readonly<MarbleMenuButton> | undefined, select: LevelSelect, state: MarbleState): void {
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
            case MarbleMenuAction.OpenMarathons:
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
            case MarbleMenuAction.OpenMarathons:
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
