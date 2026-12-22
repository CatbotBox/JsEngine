import {BeforeTranslationSystemGroup, System, Unchanged} from "@jsengine/engine/core";
import type {SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {formatHudText, UiText} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleState, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {gemTotalOf} from "./gems";
import {LEVEL_NUMBER_OFFSET, secondsText} from "./levels";
import {EVERY_SET, marathonGemCount, marathonLevelCount, marathonName, marathonRunsOf, marathonSets} from "./marathonCourses";
import {MarbleMenuAction, MarbleMenuButton, RecordCell, RecordColumn, RecordsHeading} from "./menuComponents";
import {actionSteps, backPressed, chosenMenuButton, MenuButtonFinder} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {marbleProgressOf} from "./progress";
import type {RankedRun} from "./rankedRuns";
import {TitlePanelControl} from "./titlePanels";
import {MarbleTitleSystem} from "./titleMenu";

const RECORDS_PREFAB_FIELD = "MarbleConfig.records.prefab";
const NO_STEPS = 0;
const NO_GEMS = 0;
const ONE_PAGE = 1;
const NO_PAGE = -1;
const NO_TEXT = "";
const NO_RUNS: readonly RankedRun[] = [];
const CELL_ROWS = {read: {cell: RecordCell}, write: {label: UiText}};
const HEADING_ROWS = {write: {label: UiText}};

export class MarbleRecordsSystem extends System {
    private readonly _buttons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _cells = this.createEntityQuery([RecordCell, UiText]);
    private readonly _headings = this.createEntityQuery([RecordsHeading, UiText]);
    private readonly _control = new TitlePanelControl({
        kind: TitlePanel.Records,
        openAction: MarbleMenuAction.OpenRecords,
        prefabField: RECORDS_PREFAB_FIELD,
        prefabOf: config => config.records.prefab,
    }, new MenuButtonFinder(this._buttons));
    private _actions!: ProjectInputActions;
    private _config!: MarbleConfig;
    private _page = NO_PAGE;
    private _shownPage = NO_PAGE;
    private _shownRevision = NO_PAGE;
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
        const state = this.world.resources.get(MarbleState), input = this.world.resources.get(Input), actions = this._actions;
        this._config = this.world.resources.get(MarbleConfig);
        if (!this._control.isOpen) {
            if (this._control.openWhenChosen(this.world, state, input, actions.menuConfirm)) this.openAt(state.levelIndex);
            return;
        }
        if (!this._control.ready(this.world, state)) return;
        if (backPressed(input, actions)) {
            this._control.closeWithSound(this.world, state);
            return;
        }
        const chosen = chosenMenuButton(this.world, input, actions.menuConfirm)?.action;
        if (chosen === MarbleMenuAction.ClosePanel) {
            this._control.closeWithSound(this.world, state);
            return;
        }
        if (chosen === MarbleMenuAction.PreviousPage) this.turn(-ONE_PAGE);
        else if (chosen === MarbleMenuAction.NextPage) this.turn(ONE_PAGE);
        else this.turn(actionSteps(this.world, input, actions.navigateRight) - actionSteps(this.world, input, actions.navigateLeft));
        this._control.navigate(this.world, input, actions);
        this.refresh();
    }

    private openAt(levelIndex: number): void {
        this._page = levelIndex;
        this._shownPage = NO_PAGE;
    }

    private turn(steps: number): void {
        if (steps === NO_STEPS) return;
        const pages = this._config.levels.length + marathonSets(this._config).length;
        this._page = ((this._page + steps) % pages + pages) % pages;
        playMenuSound(this.world, MenuSound.Move);
    }

    private refresh(): void {
        const revision = marbleProgressOf(this.world).revision;
        if (this._shownPage === this._page && this._shownRevision === revision) return;
        this._shownPage = this._page;
        this._shownRevision = revision;
        this.choosePage();
        this._headings.stream(HEADING_ROWS).consume(this.showHeading);
        this._cells.stream(CELL_ROWS).consume(this.showCell);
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
