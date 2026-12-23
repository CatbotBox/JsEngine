import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, UiFocus, UiInteractable, UiText} from "@jsengine/engine/ui";
import {GameMenu} from "@jsengine/engine/ui/gameMenu";
import {MarbleConfig, MarbleMedal, MarbleState, TitlePanel} from "../generated/config";
import {secondsText} from "./levels";
import {startMarathon} from "./marathon";
import {marathonLevelCount, marathonLockText, marathonMedalTimes, marathonName, marathonOpen, marathonRunsOf, marathonSets} from "./marathonCourses";
import {MarathonCell, MarathonChoiceDetail, MarathonColumn, MarathonTable, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {marbleProgressOf, medalFor} from "./progress";
import {FIRST_PLACE} from "./rankedRuns";
import type {MarbleProgressData} from "./saveDocument";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {closeTitlePanel, MarbleTitleSystem} from "./titleMenu";

const CHOICE_PREFAB_FIELD = "MarbleConfig.marathon.choicePrefab";
const ROW_PREFAB_FIELD = "MarbleConfig.marathon.choiceRowPrefab";
const FIRST_SET = 0;
const NO_TEXT = "";
const SHOWN = true;
const HIDDEN = false;
const WITH_ENTITIES = {includeEntity: true} as const;
const WITH_DISABLED_ENTITIES = {includeEntity: true, includeDisabled: true} as const;
const TABLE_ROWS = {read: {table: MarathonTable}};
const CELL_ROWS = {read: {cell: MarathonCell}, write: {label: UiText}};
const BUTTON_ROWS = {read: {cell: MarathonCell}, write: {interactable: UiInteractable}};
const DETAIL_ROWS = {write: {label: UiText}};

type CellPlace = Readonly<Pick<MarathonCell, "setIndex" | "column">>;

export class MarbleMarathonChoiceSystem extends System {
    private readonly _tables = this.createEntityQuery([MarathonTable]);
    private readonly _cells = this.createEntityQuery([MarathonCell, UiText]);
    private readonly _rowButtons = this.createEntityQuery([MarathonCell, UiInteractable]);
    private readonly _details = this.createEntityQuery([MarathonChoiceDetail, UiText]);
    private readonly _menu = new GameMenu(this.world, MarbleMenuButton);
    private readonly _toShow: Entity[] = [];
    private readonly _toHide: Entity[] = [];
    private _config!: MarbleConfig;
    private _progress!: MarbleProgressData;
    private _table: Entity = NULL_ENTITY;
    private _rowsPending = false;
    private _preferredSet = FIRST_SET;
    private _focusSet = FIRST_SET;
    private _describedEntity: Entity = NULL_ENTITY;
    private _detail = NO_TEXT;

    protected override systemGroup() {
        return BeforeTranslationSystemGroup;
    }

    override updateAfter(): readonly SystemCtor<System>[] {
        return [MarbleTitleSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(MarbleConfig);
        this.requireResourceForUpdate(MarbleState);
    }

    onUpdate(): void {
        const resources = this.world.resources, state = resources.get(MarbleState), wanted = state.titlePanel === TitlePanel.Marathons;
        this._config = resources.get(MarbleConfig);
        this._progress = marbleProgressOf(this.world).data;
        if (!this._menu.isOpen) {
            if (wanted) this.open();
            return;
        }
        if (this._rowsPending && this._menu.isSpawned) this.fillTable();
        resources.get(Input).claimTap();
        const action = this._menu.run(MarbleMenuAction.ClosePanel);
        if (!wanted || action === MarbleMenuAction.ClosePanel) closeTitlePanel(state, TitlePanel.Marathons, this._menu);
        else if (action === MarbleMenuAction.StartMarathon) this.start(state);
        else if (this._menu.isSpawned) this.showDetail();
    }

    private open(): void {
        this._menu.openOver(requirePrefab(this._config.marathon.choicePrefab, CHOICE_PREFAB_FIELD, MARBLE_CONFIG_FILE));
        this._menu.focus(button => button.action === MarbleMenuAction.StartMarathon);
        this._rowsPending = true;
    }

    private start(state: MarbleState): void {
        const setIndex = this.setIndexOf(this._menu.chosen);
        if (setIndex === undefined) return;
        this._preferredSet = setIndex;
        this._menu.leave();
        state.titlePanel = TitlePanel.None;
        startMarathon(this.world, setIndex);
    }

    private setIndexOf(button: Entity): number | undefined {
        return this.entityManager.exists(button) ? this.entityManager.getComponent<MarathonCell>(button, MarathonCell)?.setIndex : undefined;
    }

    private fillTable(): void {
        this._rowsPending = false;
        this._describedEntity = NULL_ENTITY;
        this._tables.stream(TABLE_ROWS, WITH_ENTITIES).consume(({entity}) => {
            this._table = entity;
        });
        const sets = marathonSets(this._config), openSets = sets.filter(setIndex => marathonOpen(this._config, this._progress, setIndex));
        for (const setIndex of sets) this.addRow(setIndex);
        this._focusSet = openSets.includes(this._preferredSet) ? this._preferredSet : openSets[FIRST_SET];
        this._toShow.length = 0;
        this._toHide.length = 0;
        this._cells.stream(CELL_ROWS, WITH_DISABLED_ENTITIES).consume(this.fillCell);
        for (const entity of this._toShow) this.entityManager.setEnabledState(entity, SHOWN);
        for (const entity of this._toHide) this.entityManager.setEnabledState(entity, HIDDEN);
        this._rowButtons.stream(BUTTON_ROWS).consume(this.lockButton);
        this._menu.focus((_, entity) => this.setIndexOf(entity) === this._focusSet);
    }

    private addRow(setIndex: number): void {
        const prefab = requirePrefab(this._config.marathon.choiceRowPrefab, ROW_PREFAB_FIELD, MARBLE_CONFIG_FILE), entityManager = this.entityManager;
        const spawned = this.world.resources.get(PrefabSpawner).spawn(entityManager, prefab);
        entityManager.addComponent(spawned.root, new Parent(this._table));
        for (const entity of spawned.entities) {
            const cell = entityManager.getComponent<MarathonCell>(entity, MarathonCell);
            if (cell !== undefined) entityManager.setComponent(entity, Object.assign(new MarathonCell(), {column: cell.column, setIndex}));
        }
    }

    private showDetail(): void {
        const focused = this.world.resources.getOrCreate(UiFocus).focused;
        if (focused === this._describedEntity) return;
        this._describedEntity = focused;
        this._detail = this.detailTextOf(focused);
        this._details.stream(DETAIL_ROWS).consume(this.writeDetail);
    }

    private detailTextOf(focused: Entity): string {
        const title = this._config.title, setIndex = this.setIndexOf(focused);
        if (setIndex === undefined) return this._menu.focusedAction() === undefined ? NO_TEXT : title.backDetailText;
        const times = marathonMedalTimes(this._config, setIndex);
        return formatHudText(title.medalTargetsText, {gold: secondsText(times.goldMs), silver: secondsText(times.silverMs), bronze: secondsText(times.bronzeMs)});
    }

    private bestMedalOf(setIndex: number): MarbleMedal {
        const best = marathonRunsOf(this._config, this._progress, setIndex)[FIRST_PLACE];
        return best === undefined ? MarbleMedal.None : medalFor(marathonMedalTimes(this._config, setIndex), best.timeMs);
    }

    private cellTextOf({setIndex, column}: CellPlace): string {
        const config = this._config, progress = this._progress, best = marathonRunsOf(config, progress, setIndex)[FIRST_PLACE];
        switch (column) {
            case MarathonColumn.Name:
                return marathonName(config, setIndex);
            case MarathonColumn.Levels:
                return formatHudText(config.stats.texts.countText, {count: marathonLevelCount(config, setIndex)});
            case MarathonColumn.BestTime:
                return best === undefined ? config.title.noRecordText : formatHudText(config.title.timeText, {time: secondsText(best.timeMs)});
            case MarathonColumn.BestMedal:
                return best === undefined ? config.title.noRecordText : config.medalNames[this.bestMedalOf(setIndex)];
            case MarathonColumn.Lock:
                return marathonLockText(config, progress, setIndex, config.marathon.texts.lockedRowText);
        }
    }

    private columnShown({setIndex, column}: CellPlace): boolean {
        const open = marathonOpen(this._config, this._progress, setIndex);
        if (column === MarathonColumn.Lock) return !open;
        return open || (column !== MarathonColumn.BestTime && column !== MarathonColumn.BestMedal);
    }

    private readonly fillCell = ({entity, cell, label}: {entity: Entity; cell: CellPlace; label: UiText}): void => {
        label.text = this.cellTextOf(cell);
        if (cell.column === MarathonColumn.BestMedal) label.foreground = this._config.medalColors[this.bestMedalOf(cell.setIndex)];
        const shown = this.columnShown(cell);
        if (this.entityManager.isEnabled(entity) !== shown) (shown ? this._toShow : this._toHide).push(entity);
    };

    private readonly lockButton = ({cell, interactable}: {cell: CellPlace; interactable: UiInteractable}): void => {
        interactable.disabled = !marathonOpen(this._config, this._progress, cell.setIndex);
    };

    private readonly writeDetail = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._detail) return Unchanged;
        label.text = this._detail;
        return undefined;
    };
}
