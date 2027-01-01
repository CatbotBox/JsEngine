import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {requirePrefab} from "@jsengine/engine/scene";
import {Color, resolveTextColorRgb} from "@jsengine/engine/rendering";
import {formatHudText, UiImage, UiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarbleMedal, MarblePhase, MarbleRecord, MarbleState, MarbleUiStyle} from "../generated/resources";
import type {MedalTimes} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {endingOffered} from "./endingTexts";
import {isLastLevel, LEVEL_NUMBER_OFFSET, levelIndexAfter, secondsText} from "./levels";
import {MarbleMenuAction, MarbleMenuButton, ResultEmblem, ResultLine, ResultText} from "./menuComponents";
import {MarblePauseSystem} from "./pauseMenu";
import {marathonRunning} from "./marathon";
import {MedalPicture, MedalPictures} from "./medalPictures";
import {arrangeOffered} from "./offeredLayout";
import {levelBoard, openMarbleNameMenu} from "./onlineRecords";
import {OnlineResult} from "./onlineResult";
import {bestTimesTotalMs, marbleProgressOf, medalAbove, medalTimeMs} from "./progress";
import {gemTotalOf} from "./gems";
import {FIRST_PLACE} from "./rankedRuns";
import {bestDeltaColorOf, bestDeltaTextOf} from "./bestDelta";
import {ResultJingles} from "./resultJingles";
import {loadMarbleLevel, loadMarbleTitle, MARBLE_CONFIG_FILE} from "./sceneFlow";
import {MarbleTitleSystem} from "./titleMenu";
import {UiPicture} from "./uiPictures";

const RESULTS_PREFAB_FIELD = "MarbleConfig.resultsPrefab";
const NO_TEXT = "";
const CELEBRATION_OVER_MS = 0;
const UNNAMED_LEVEL = "";
const NO_GEMS = 0;
const SECOND_PLACE = 1;
const HIDDEN = false;
const SHOWN = true;
const LINE_ROWS = {read: {line: ResultText}, write: {label: UiText}};
const EMBLEM_ROWS = {write: {emblem: UiImage}};
const WITH_DISABLED = {includeDisabled: true} as const;

export function recordTextOf(config: MarbleConfig, record: MarbleRecord): string {
    switch (record) {
        case MarbleRecord.FirstClear:
            return config.results.firstClearText;
        case MarbleRecord.NewBest:
            return config.results.newBestText;
        case MarbleRecord.MostGems:
            return config.results.mostGemsText;
        case MarbleRecord.FewestFalls:
            return config.results.fewestFallsText;
        default:
            return NO_TEXT;
    }
}

export function rankTextOf(config: MarbleConfig, rank: number): string {
    return rank > FIRST_PLACE ? config.results.rankTexts[rank - SECOND_PLACE] ?? NO_TEXT : NO_TEXT;
}

export function medalTextOf(config: MarbleConfig, medal: MarbleMedal): string {
    return medal === MarbleMedal.None ? config.results.noMedalText : formatHudText(config.results.medalText, {medal: config.medalNames[medal]});
}

function gemsTextOf(config: MarbleConfig, state: MarbleState): string {
    const total = gemTotalOf(config, state.levelIndex);
    if (total === NO_GEMS) return NO_TEXT;
    return formatHudText(state.gems >= total ? config.results.allGemsText : config.results.gemsText, {gems: state.gems, total});
}

export function nextMedalTextOf(config: MarbleConfig, timesOrNone: MedalTimes | undefined, medal: MarbleMedal): string {
    const above = medalAbove(medal);
    if (above === undefined || timesOrNone === undefined) return NO_TEXT;
    return formatHudText(config.results.nextMedalText, {medal: config.medalNames[above], time: secondsText(medalTimeMs(timesOrNone, above))});
}

export class MarbleResultsSystem extends System {
    private readonly _lines = this.createEntityQuery([ResultText, UiText]);
    private readonly _emblems = this.createEntityQuery([ResultEmblem, UiImage]);
    private readonly _medalPictures = new MedalPictures(this.createEntityQuery([MedalPicture, UiPicture, UiImage]));
    private readonly _jingles = new ResultJingles();
    private readonly _menu = new GameMenu(this, MarbleMenuButton);
    private readonly _online = new OnlineResult(this._menu);
    private readonly _nameMenu = new NameMenuWatch();
    private readonly _lineTexts = new Map<ResultLine, string>();
    private _revealPending = false;
    private _actions!: ProjectInputActions;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarblePauseSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleUiStyle);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), config = this.world.resources.get(MarbleConfig);
        if (state.phase !== MarblePhase.Won || marathonRunning(this.world)) {
            if (this._menu.isOpen) this.close();
            return;
        }
        if (state.endingOpen) return;
        if (!this._menu.isOpen) {
            if (state.celebrationRemainingMs <= CELEBRATION_OVER_MS) this.open(config);
            return;
        }
        if (!this._menu.isSpawned) return;
        if (this._revealPending) {
            this.reveal(state, config);
            this._jingles.start(this.world, config, state);
            return;
        }
        this._jingles.advance(this.world, config, this.world.time.deltaTimeMs);
        const nameMenu = this._nameMenu.phaseIn(this.world), board = this.boardOf(state, config);
        if (nameMenu === NameMenuPhase.Open) return;
        this._online.follow(this.world, board);
        if (nameMenu === NameMenuPhase.Closed) this.runMenu(state);
        else if (!this._online.needsName(this.world, board)) this._menu.focus(this.primaryAction(state, config));
    }

    private boardOf(state: MarbleState, config: MarbleConfig): LeaderboardKey | undefined {
        const level = config.levels[state.levelIndex];
        return level === undefined ? undefined : levelBoard(level);
    }

    private makeOnlineRoom(state: MarbleState, config: MarbleConfig): void {
        if (!leaderboardsOf(this.world).offered || !endingOffered(config, marbleProgressOf(this.world).data, state)) return;
        for (const entity of this._menu.entities) arrangeOffered(this.world, entity);
    }

    private onlineLine(): Entity {
        return this._menu.entities.find(entity => this.entityManager.getComponent<ResultText>(entity, ResultText)?.line === ResultLine.Online) ?? NULL_ENTITY;
    }

    private open(config: MarbleConfig): void {
        this._menu.open(requirePrefab(config.resultsPrefab, RESULTS_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        this.hideEntities();
        this._revealPending = true;
    }

    private close(): void {
        this._menu.close();
        this._jingles.cancel();
        this._revealPending = false;
    }

    private hideEntities(): void {
        const buffer = commandBufferOf(this.world);
        for (const entity of this._menu.entities) buffer.setEnabledState(entity, HIDDEN);
    }

    private reveal(state: MarbleState, config: MarbleConfig): void {
        this.fillLines(state, config);
        this.fillEmblem(state, config);
        this._medalPictures.show(this.world, state.medal);
        const entityManager = this.world.entityManager, buffer = commandBufferOf(this.world);
        for (const entity of this._menu.entities) {
            const emptyLine = entityManager.hasComponent(entity, ResultText) && entityManager.getComponent<UiText>(entity, UiText)?.text === NO_TEXT;
            const unofferedButton = !this.offers(entityManager.getComponent<MarbleMenuButton>(entity, MarbleMenuButton)?.action, state, config);
            const emptyEmblem = entityManager.hasComponent(entity, ResultEmblem) && config.medalEmblems[state.medal] === undefined;
            if (!emptyLine && !unofferedButton && !emptyEmblem) buffer.setEnabledState(entity, SHOWN);
        }
        this.makeOnlineRoom(state, config);
        this._online.reveal(this.world, this.onlineLine(), this.boardOf(state, config));
        this._revealPending = false;
        this._menu.focus(this.primaryAction(state, config));
    }

    private offers(actionOrNone: MarbleMenuAction | undefined, state: MarbleState, config: MarbleConfig): boolean {
        const ending = endingOffered(config, marbleProgressOf(this.world).data, state);
        if (actionOrNone === MarbleMenuAction.OpenEnding) return ending;
        if (actionOrNone === MarbleMenuAction.EnterName) return false;
        return actionOrNone !== MarbleMenuAction.NextLevel || !(ending || isLastLevel(config, state.levelIndex));
    }

    private primaryAction(state: MarbleState, config: MarbleConfig): MarbleMenuAction {
        if (this.offers(MarbleMenuAction.OpenEnding, state, config)) return MarbleMenuAction.OpenEnding;
        return this.offers(MarbleMenuAction.NextLevel, state, config) ? MarbleMenuAction.NextLevel : MarbleMenuAction.LevelSelect;
    }

    private fillLines(state: MarbleState, config: MarbleConfig): void {
        const progress = marbleProgressOf(this.world).data, texts = this._lineTexts;
        const finished = endingOffered(config, progress, state);
        const name = config.levels[state.levelIndex]?.name ?? UNNAMED_LEVEL;
        texts.set(ResultLine.Level, formatHudText(config.levelText, {number: state.levelIndex + LEVEL_NUMBER_OFFSET, name}));
        texts.set(ResultLine.Run, formatHudText(config.results.runText, {time: secondsText(state.elapsedMs), falls: state.falls}));
        texts.set(ResultLine.Time, formatHudText(config.title.timeText, {time: secondsText(state.elapsedMs)}));
        texts.set(ResultLine.Falls, formatHudText(this.world.resources.get(MarbleUiStyle).hud.fallsText, {falls: state.falls}));
        texts.set(ResultLine.Gems, gemsTextOf(config, state));
        texts.set(ResultLine.Best, bestDeltaTextOf(config, state));
        texts.set(ResultLine.Medal, medalTextOf(config, state.medal));
        texts.set(ResultLine.NextMedal, nextMedalTextOf(config, config.levels[state.levelIndex]?.medalTimes, state.medal));
        texts.set(ResultLine.Record, recordTextOf(config, state.record));
        texts.set(ResultLine.Rank, rankTextOf(config, state.rank));
        texts.set(ResultLine.Cleared, finished ? config.results.allClearedText : NO_TEXT);
        texts.set(ResultLine.BestTotal, finished ? formatHudText(config.results.bestTotalText, {time: secondsText(bestTimesTotalMs(config, progress))}) : NO_TEXT);
        const medalColor = config.medalColors[state.medal], deltaColor = bestDeltaColorOf(config, state);
        this._lines.stream(LINE_ROWS, WITH_DISABLED).consume(({line, label}) => {
            label.text = texts.get(line.line) ?? NO_TEXT;
            if (line.line === ResultLine.Medal) label.foreground = medalColor;
            else if (line.line === ResultLine.Best) label.foreground = deltaColor;
        });
    }

    private fillEmblem(state: MarbleState, config: MarbleConfig): void {
        const image = config.medalEmblems[state.medal], tint = resolveTextColorRgb(config.medalColors[state.medal], Color.WHITE);
        this._emblems.stream(EMBLEM_ROWS, WITH_DISABLED).consume(row => {
            row.emblem.image = image;
            row.emblem.tint = tint;
        });
    }

    private runMenu(state: MarbleState): void {
        const restarts = this.world.resources.get(Input).actionPressed(this._actions.restart);
        if (restarts) cueMenu(this.world, MenuCue.Confirm);
        const chosen = restarts ? MarbleMenuAction.RestartLevel : this._menu.run();
        if (chosen !== undefined) this.activate(chosen, state);
    }

    private activate(action: MarbleMenuAction, state: MarbleState): void {
        switch (action) {
            case MarbleMenuAction.OpenEnding:
                this._jingles.cancel();
                state.endingOpen = true;
                return;
            case MarbleMenuAction.NextLevel:
                this.close();
                loadMarbleLevel(this.world, levelIndexAfter(state.levelIndex));
                return;
            case MarbleMenuAction.RestartLevel:
                this.close();
                loadMarbleLevel(this.world, state.levelIndex);
                return;
            case MarbleMenuAction.LevelSelect:
                this.close();
                loadMarbleTitle(this.world);
                return;
            case MarbleMenuAction.EnterName:
                openMarbleNameMenu(this.world);
                return;
        }
    }
}
