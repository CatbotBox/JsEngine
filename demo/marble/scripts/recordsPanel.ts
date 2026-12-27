import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {actionSteps} from "@jsengine/engine/input";
import {leaderboardsOf} from "@jsengine/engine/leaderboards";
import type {LeaderboardKey} from "@jsengine/engine/leaderboards";
import {wrappedIndex} from "@jsengine/engine/math";
import {requirePrefab} from "@jsengine/engine/scene";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {cueMenu, GameMenu, MenuCue} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarbleState, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {gemTotalOf} from "./gems";
import {LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {EVERY_SET, marathonGemCount, marathonLevelCount, marathonName, marathonRunsOf, marathonSets} from "./marathonCourses";
import {MarbleMenuAction, MarbleMenuButton, RecordCell, RecordColumn, RecordsHeading, RecordsView} from "./menuComponents";
import {levelBoard, marathonBoard, NameMenuPhase, NameMenuWatch, openMarbleNameMenu} from "./onlineRecords";
import {OnlineRecordsView} from "./onlineRecordsView";
import {marbleProgressOf} from "./progress";
import type {RankedRun} from "./rankedRuns";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {closeTitlePanel, MarbleTitleSystem} from "./titleMenu";

const RECORDS_PREFAB_FIELD = "MarbleConfig.records.prefab";
const NO_STEPS = 0;
const NO_GEMS = 0;
const ONE_PAGE = 1;
const NO_PAGE = -1;
const PAGE_REST_MS = 200;
const NO_REST_MS = 0;
const NO_TEXT = "";
const NO_RUNS: readonly RankedRun[] = [];
const CELL_ROWS = {read: {cell: RecordCell}, write: {label: UiText}};
const HEADING_ROWS = {write: {label: UiText}};

export class MarbleRecordsSystem extends System {
    private readonly _cells = this.createEntityQuery([RecordCell, UiText]);
    private readonly _headings = this.createEntityQuery([RecordsHeading, UiText]);
    private readonly _menu = new GameMenu(this, MarbleMenuButton);
    private readonly _online = new OnlineRecordsView(this._menu);
    private readonly _nameMenu = new NameMenuWatch();
    private _actions!: ProjectInputActions;
    private _config!: MarbleConfig;
    private _page = NO_PAGE;
    private _shownPage = NO_PAGE;
    private _shownRevision = NO_PAGE;
    private _shownOnlineRevision = NO_PAGE;
    private _view: RecordsView = RecordsView.Device;
    private _offered = false;
    private _restMs = NO_REST_MS;
    private _runs: readonly RankedRun[] = NO_RUNS;
    private _gemTotal = NO_GEMS;
    private _heading = NO_TEXT;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const state = this.world.resources.get(MarbleState), wanted = state.titlePanel === TitlePanel.Records, actions = this._actions;
        this._config = this.world.resources.get(MarbleConfig);
        if (!this._menu.isOpen) {
            if (wanted) this.openAt(state.levelIndex);
            return;
        }
        const nameMenu = this._nameMenu.phaseIn(this.world);
        if (nameMenu === NameMenuPhase.Open) return;
        if (nameMenu === NameMenuPhase.JustClosed) {
            this.loadOnlineList();
            this.refresh();
            return;
        }
        const chosen = this._menu.run(MarbleMenuAction.ClosePanel);
        if (!wanted || chosen === MarbleMenuAction.ClosePanel) {
            closeTitlePanel(state, TitlePanel.Records, this._menu);
            return;
        }
        if (!this._menu.isSpawned) return;
        this.followOffer();
        if (chosen === undefined) this.turnBySteps(actionSteps(this.world, actions.navigateRight) - actionSteps(this.world, actions.navigateLeft));
        else this.activate(chosen);
        this.loadRestedPage();
        this.refresh();
    }

    private openAt(levelIndex: number): void {
        this._menu.openOver(requirePrefab(this._config.records.prefab, RECORDS_PREFAB_FIELD, MARBLE_CONFIG_FILE), MarbleMenuAction.ClosePanel);
        this._page = levelIndex;
        this._shownPage = NO_PAGE;
        this._view = RecordsView.Device;
        this._offered = false;
    }

    private followOffer(): void {
        if (this._offered || !leaderboardsOf(this.world).offered) return;
        this._offered = true;
        this._online.offer(this.world);
        this.showView(RecordsView.Device);
    }

    private activate(chosen: MarbleMenuAction): void {
        switch (chosen) {
            case MarbleMenuAction.PreviousPage:
                this.turn(-ONE_PAGE);
                return;
            case MarbleMenuAction.NextPage:
                this.turn(ONE_PAGE);
                return;
            case MarbleMenuAction.ShowDeviceRecords:
                this.showView(RecordsView.Device);
                return;
            case MarbleMenuAction.ShowOnlineRecords:
                this.showView(RecordsView.Online);
                return;
            case MarbleMenuAction.EnterName:
                openMarbleNameMenu(this.world);
                return;
        }
    }

    private showView(view: RecordsView): void {
        this._view = view;
        this._online.show(this.world, view);
        this.loadOnlineList();
    }

    private loadOnlineList(): void {
        this._shownPage = NO_PAGE;
        this._restMs = NO_REST_MS;
        if (this._view === RecordsView.Online) leaderboardsOf(this.world).refresh(this.boardOfPage());
    }

    private loadRestedPage(): void {
        if (this._restMs <= NO_REST_MS) return;
        this._restMs -= this.world.time.deltaTimeMs;
        if (this._restMs <= NO_REST_MS) this.loadOnlineList();
    }

    private boardOfPage(): LeaderboardKey {
        const config = this._config, level = config.levels[this._page];
        return level === undefined ? marathonBoard(marathonSets(config)[this._page - config.levels.length]) : levelBoard(level);
    }

    private turnBySteps(steps: number): void {
        if (steps === NO_STEPS) return;
        this.turn(steps);
        cueMenu(this.world, MenuCue.Move);
    }

    private turn(steps: number): void {
        this._page = wrappedIndex(this._page + steps, this._config.levels.length + marathonSets(this._config).length);
        this._restMs = PAGE_REST_MS;
    }

    private refresh(): void {
        const revision = marbleProgressOf(this.world).revision, onlineRevision = leaderboardsOf(this.world).revision;
        if (this._shownPage === this._page && this._shownRevision === revision && this._shownOnlineRevision === onlineRevision) return;
        this._shownPage = this._page;
        this._shownRevision = revision;
        this._shownOnlineRevision = onlineRevision;
        this.choosePage();
        this._headings.stream(HEADING_ROWS).consume(this.showHeading);
        this._cells.stream(CELL_ROWS).consume(this.showCell);
        if (this._offered) this._online.fill(this.world, this.boardOfPage(), this._gemTotal);
    }

    private choosePage(): void {
        const config = this._config, progress = marbleProgressOf(this.world).data, texts = config.records.texts;
        const level = config.levels[this._page];
        if (level === undefined) {
            const setIndex = marathonSets(config)[this._page - config.levels.length], format = setIndex === EVERY_SET ? texts.marathonPageText : texts.setMarathonPageText;
            this._heading = formatHudText(format, {name: marathonName(config, setIndex), count: marathonLevelCount(config, setIndex)});
            this._runs = marathonRunsOf(config, progress, setIndex);
            this._gemTotal = marathonGemCount(config, setIndex);
            return;
        }
        this._heading = formatHudText(texts.levelPageText, {number: this._page + LEVEL_NUMBER_OFFSET, name: level.name});
        this._runs = progress.records.get(level.id)?.topRuns ?? NO_RUNS;
        this._gemTotal = gemTotalOf(config, this._page);
    }

    private cellTextOf(cell: Readonly<Pick<RecordCell, "place" | "column">>): string {
        const texts = this._config.records.texts, run = this._runs[cell.place];
        if (run === undefined) return cell.column === RecordColumn.Time ? texts.emptyText : NO_TEXT;
        switch (cell.column) {
            case RecordColumn.Time:
                return formatHudText(texts.timeText, {time: secondsText(run.timeMs)});
            case RecordColumn.Falls:
                return formatHudText(texts.fallsText, {falls: run.falls});
            case RecordColumn.Gems:
                return formatHudText(texts.gemsText, {gems: run.gems, total: this._gemTotal});
            case RecordColumn.Date:
                return run.date ?? texts.emptyText;
        }
    }

    private readonly showHeading = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._heading) return Unchanged;
        label.text = this._heading;
        return undefined;
    };

    private readonly showCell = ({cell, label}: {cell: Readonly<Pick<RecordCell, "place" | "column">>; label: UiText}): typeof Unchanged | undefined => {
        const text = this.cellTextOf(cell);
        if (label.text === text) return Unchanged;
        label.text = text;
        return undefined;
    };
}
