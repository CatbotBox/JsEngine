import {BeforeTranslationSystemGroup, commandBufferOf, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {NameMenuPhase, NameMenuWatch} from "@jsengine/engine/leaderboards/menu";
import {MS_PER_SECOND} from "@jsengine/engine/math";
import {TextColor} from "@jsengine/engine/rendering";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudText, UiImage, UiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarbleMarathon, MarblePhase, MarbleState} from "../generated/resources";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {splitText} from "./ghostSplits";
import {LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {marathonFinished, marathonNextLevel, restartMarathon} from "./marathon";
import {marathonGemCount, marathonMedalTimes, marathonName, marathonRunsOf} from "./marathonCourses";
import {MarathonLine, MarathonText, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {marathonBoard, openMarbleNameMenu} from "./onlineRecords";
import {OnlineResult} from "./onlineResult";
import {MarblePauseSystem} from "./pauseMenu";
import {marbleProgressOf, medalFor} from "./progress";
import {MedalPicture, MedalPictures} from "./medalPictures";
import {FIRST_PLACE} from "./rankedRuns";
import {MarbleResultsSystem, medalTextOf, nextMedalTextOf, rankTextOf, recordTextOf} from "./resultsPanel";
import {loadMarbleLevel, loadMarbleTitle, MARBLE_CONFIG_FILE} from "./sceneFlow";
import {UiPicture} from "./uiPictures";

const INTERSTITIAL_PREFAB_FIELD = "MarbleConfig.marathon.interstitialPrefab";
const RESULTS_PREFAB_FIELD = "MarbleConfig.marathon.resultsPrefab";
const NO_TEXT = "";
const NO_MS = 0;
const NO_SECONDS = -1;
const CELEBRATION_OVER_MS = 0;
const PREVIOUS_SPLIT = 1;
const ONE_MARATHON = 1;
const HIDDEN = false;
const SHOWN = true;
const LINE_ROWS = {read: {line: MarathonText}, write: {label: UiText}};
const WITH_DISABLED = {includeDisabled: true} as const;

export class MarbleMarathonSystem extends System {
    private readonly _lines = this.createEntityQuery([MarathonText, UiText]);
    private readonly _medalPictures = new MedalPictures(this.createEntityQuery([MedalPicture, UiPicture, UiImage]));
    private readonly _menu = new GameMenu(this, MarbleMenuButton);
    private readonly _online = new OnlineResult(this._menu);
    private readonly _nameMenu = new NameMenuWatch();
    private readonly _lineTexts = new Map<MarathonLine, string>();
    private _actions!: ProjectInputActions;
    private _revealPending = false;
    private _shownSeconds = NO_SECONDS;
    private _nextText = NO_TEXT;
    private _medalColor: TextColor = TextColor.DEFAULT;
    private _splitColor: TextColor = TextColor.DEFAULT;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarblePauseSystem];
    }

    override updateBefore(): readonly SystemCtor<System>[] {
        return [MarbleResultsSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this.requireResourceForUpdate(MarbleMarathon);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources, state = resources.get(MarbleState), config = resources.get(MarbleConfig), marathon = resources.get(MarbleMarathon);
        if (!marathon.active || state.phase !== MarblePhase.Won) {
            if (this._menu.isOpen) this.close();
            return;
        }
        if (!this._menu.isOpen) {
            if (state.celebrationRemainingMs <= CELEBRATION_OVER_MS) this.open(config, marathon);
            return;
        }
        if (!this._menu.isSpawned) return;
        if (this._revealPending) {
            this.reveal(state, config, marathon);
            return;
        }
        if (marathonFinished(config, marathon)) this.followResults(resources.get(Input), marathon);
        else this.runInterstitial(config, marathon);
    }

    private open(config: MarbleConfig, marathon: MarbleMarathon): void {
        const finished = marathonFinished(config, marathon);
        const prefab = finished ? config.marathon.resultsPrefab : config.marathon.interstitialPrefab;
        this._menu.open(requirePrefab(prefab, finished ? RESULTS_PREFAB_FIELD : INTERSTITIAL_PREFAB_FIELD, MARBLE_CONFIG_FILE), finished ? MarbleMenuAction.LevelSelect : MarbleMenuAction.ContinueMarathon);
        const buffer = commandBufferOf(this.world);
        for (const entity of this._menu.entities) buffer.setEnabledState(entity, HIDDEN);
        this._revealPending = true;
        this._shownSeconds = NO_SECONDS;
    }

    private close(): void {
        this._menu.close();
        this._revealPending = false;
    }

    private reveal(state: MarbleState, config: MarbleConfig, marathon: MarbleMarathon): void {
        if (marathonFinished(config, marathon)) this.chooseResultsLines(config, marathon);
        else this.chooseInterstitialLines(state, config, marathon);
        this._lines.stream(LINE_ROWS, WITH_DISABLED).consume(this.fillLine);
        const entityManager = this.world.entityManager, buffer = commandBufferOf(this.world);
        for (const entity of this._menu.entities) {
            const emptyLine = entityManager.hasComponent(entity, MarathonText) && entityManager.getComponent<UiText>(entity, UiText)?.text === NO_TEXT;
            const entersName = entityManager.getComponent<MarbleMenuButton>(entity, MarbleMenuButton)?.action === MarbleMenuAction.EnterName;
            if (!emptyLine && !entersName) buffer.setEnabledState(entity, SHOWN);
        }
        if (marathonFinished(config, marathon)) this._online.reveal(this.world, this.onlineLine(), marathonBoard(marathon.setIndex));
        this._revealPending = false;
    }

    private chooseInterstitialLines(state: MarbleState, config: MarbleConfig, marathon: MarbleMarathon): void {
        const texts = config.marathon.texts, lines = this._lineTexts, level = config.levels[state.levelIndex];
        lines.clear();
        lines.set(MarathonLine.LevelDone, formatHudText(texts.levelDoneText, {number: state.levelIndex + LEVEL_NUMBER_OFFSET, name: level?.name ?? NO_TEXT}));
        lines.set(MarathonLine.LevelRun, formatHudText(texts.levelRunText, {time: secondsText(state.elapsedMs), falls: state.falls}));
        lines.set(MarathonLine.LevelRecord, state.rank > FIRST_PLACE ? rankTextOf(config, state.rank) : recordTextOf(config, state.record));
        lines.set(MarathonLine.Total, formatHudText(texts.totalText, {time: secondsText(marathon.finishedMs), falls: marathon.finishedFalls}));
        const bestMs = marathonRunsOf(config, marbleProgressOf(this.world).data, marathon.setIndex)[FIRST_PLACE]?.splitsMs[marathon.levelsDone - PREVIOUS_SPLIT];
        if (bestMs !== undefined) {
            const splitMs = marathon.finishedMs - bestMs;
            lines.set(MarathonLine.BestSplit, formatHudText(texts.bestSplitText, {time: secondsText(bestMs), split: splitText(config, splitMs)}));
            this._splitColor = splitMs <= NO_MS ? config.ghostRace.aheadColor : config.ghostRace.behindColor;
        }
        lines.set(MarathonLine.Next, this.nextLevelText(config, marathon));
    }

    private chooseResultsLines(config: MarbleConfig, marathon: MarbleMarathon): void {
        const texts = config.marathon.texts, lines = this._lineTexts, times = marathonMedalTimes(config, marathon.setIndex), medal = medalFor(times, marathon.finishedMs);
        lines.clear();
        lines.set(MarathonLine.Finished, formatHudText(texts.finishedText, {name: marathonName(config, marathon.setIndex)}));
        lines.set(MarathonLine.Total, formatHudText(texts.totalText, {time: secondsText(marathon.finishedMs), falls: marathon.finishedFalls}));
        lines.set(MarathonLine.Gems, formatHudText(texts.gemsText, {gems: marathon.finishedGems, total: marathonGemCount(config, marathon.setIndex)}));
        lines.set(MarathonLine.Medal, medalTextOf(config, medal));
        lines.set(MarathonLine.NextMedal, nextMedalTextOf(config, times, medal));
        lines.set(MarathonLine.Record, this.marathonRecordText(config, marathon));
        this._medalColor = config.medalColors[medal];
        this._medalPictures.show(this.world, medal);
    }

    private marathonRecordText(config: MarbleConfig, {rank, setIndex}: MarbleMarathon): string {
        if (rank !== FIRST_PLACE) return rankTextOf(config, rank);
        return marathonRunsOf(config, marbleProgressOf(this.world).data, setIndex).length === ONE_MARATHON ? config.marathon.texts.firstFinishText : config.results.newBestText;
    }

    private nextLevelText(config: MarbleConfig, marathon: MarbleMarathon): string {
        const seconds = Math.ceil(marathon.interstitialRemainingMs / MS_PER_SECOND);
        if (seconds !== this._shownSeconds) {
            this._shownSeconds = seconds;
            this._nextText = formatHudText(config.marathon.texts.nextLevelText, {name: config.levels[marathonNextLevel(config, marathon)]?.name ?? NO_TEXT, seconds});
        }
        return this._nextText;
    }

    private runInterstitial(config: MarbleConfig, marathon: MarbleMarathon): void {
        marathon.interstitialRemainingMs = Math.max(NO_MS, marathon.interstitialRemainingMs - this.world.time.deltaTimeMs);
        if (this._menu.run() === MarbleMenuAction.ContinueMarathon || marathon.interstitialRemainingMs <= NO_MS) {
            this.close();
            loadMarbleLevel(this.world, marathonNextLevel(config, marathon));
            return;
        }
        const shownSeconds = this._shownSeconds, text = this.nextLevelText(config, marathon);
        if (this._shownSeconds !== shownSeconds) {
            this._lineTexts.set(MarathonLine.Next, text);
            this._lines.stream(LINE_ROWS).consume(this.fillLine);
        }
    }

    private onlineLine(): Entity {
        return this._menu.entities.find(entity => this.entityManager.getComponent<MarathonText>(entity, MarathonText)?.line === MarathonLine.Online) ?? NULL_ENTITY;
    }

    private followResults(input: Input, {setIndex}: MarbleMarathon): void {
        const nameMenu = this._nameMenu.phaseIn(this.world), board = marathonBoard(setIndex);
        if (nameMenu === NameMenuPhase.Open) return;
        this._online.follow(this.world, board);
        if (nameMenu === NameMenuPhase.Closed) this.runResults(input);
        else if (!this._online.needsName(this.world, board)) this._menu.focus(MarbleMenuAction.LevelSelect);
    }

    private runResults(input: Input): void {
        const restarts = input.actionPressed(this._actions.restart);
        if (restarts) cueMenu(this.world, MenuCue.Confirm);
        switch (restarts ? MarbleMenuAction.RestartMarathon : this._menu.run()) {
            case MarbleMenuAction.RestartMarathon:
                this.close();
                restartMarathon(this.world);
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

    private readonly fillLine = ({line, label}: {line: Readonly<Pick<MarathonText, "line">>; label: UiText}): typeof Unchanged | undefined => {
        const text = this._lineTexts.get(line.line) ?? NO_TEXT;
        if (line.line === MarathonLine.Medal) label.foreground = this._medalColor;
        else if (line.line === MarathonLine.BestSplit) label.foreground = this._splitColor;
        else if (label.text === text) return Unchanged;
        label.text = text;
        return undefined;
    };
}
