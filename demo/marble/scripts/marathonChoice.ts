import {BeforeTranslationSystemGroup, NULL_ENTITY, System, Unchanged} from "@jsengine/engine/core";
import type {Entity, SystemCtor} from "@jsengine/engine/core";
import {Input} from "@jsengine/engine/input";
import {PrefabSpawner, requirePrefab} from "@jsengine/engine/scene";
import {Parent} from "@jsengine/engine/translation";
import {formatHudText, NOT_IN_TREE, UiFocus, UiInteractable, UiText, UiTreeIndex} from "@jsengine/engine/ui";
import {MarbleConfig, MarbleMedal, MarbleState, TitlePanel} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";
import {secondsText} from "./levels";
import {startMarathon} from "./marathon";
import {anyMarathonOpen, marathonLevelCount, marathonLockText, marathonMedalTimes, marathonName, marathonOpen, marathonRunsOf, marathonSets} from "./marathonCourses";
import {MarathonCell, MarathonChoiceDetail, MarathonColumn, MarathonTable, MarbleMenuAction, MarbleMenuButton} from "./menuComponents";
import {backPressed, chosenMenuEntity, enabledMenuButtonOf, MenuButtonFinder, pressedLockedMenuButton} from "./menus";
import {MenuSound, playMenuSound} from "./menuSounds";
import {marbleProgressOf, medalFor} from "./progress";
import {FIRST_PLACE} from "./rankedRuns";
import type {MarbleProgressData} from "./saveDocument";
import {MARBLE_CONFIG_FILE} from "./sceneFlow";
import {TitlePanelControl} from "./titlePanels";
import {MarbleTitleSystem} from "./titleMenu";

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
const FOCUS_ROWS = {read: {cell: MarathonCell}};
const DETAIL_ROWS = {write: {label: UiText}};

type CellPlace = Readonly<Pick<MarathonCell, "setIndex" | "column">>;

export class MarbleMarathonChoiceSystem extends System {
    private readonly _menuButtons = this.createEntityQuery([MarbleMenuButton]);
    private readonly _tables = this.createEntityQuery([MarathonTable]);
    private readonly _cells = this.createEntityQuery([MarathonCell, UiText]);
    private readonly _rowButtons = this.createEntityQuery([MarathonCell, UiInteractable]);
    private readonly _details = this.createEntityQuery([MarathonChoiceDetail, UiText]);
    private readonly _control = new TitlePanelControl({
        kind: TitlePanel.Marathons,
        openAction: MarbleMenuAction.OpenMarathons,
        prefabField: CHOICE_PREFAB_FIELD,
        prefabOf: config => config.marathon.choicePrefab,
        placeFocus: () => this.focusRow(),
    }, new MenuButtonFinder(this._menuButtons));
    private readonly _toShow: Entity[] = [];
    private readonly _toHide: Entity[] = [];
    private _actions!: ProjectInputActions;
    private _config!: MarbleConfig;
    private _progress!: MarbleProgressData;
    private _table: Entity = NULL_ENTITY;
    private _rowsPending = false;
    private _preferredSet = FIRST_SET;
    private _focusSet = FIRST_SET;
    private _focusEntity: Entity = NULL_ENTITY;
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
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const resources = this.world.resources, state = resources.get(MarbleState), input = resources.get(Input), actions = this._actions;
        this._config = resources.get(MarbleConfig);
        this._progress = marbleProgressOf(this.world).data;
        if (!this._control.isOpen) {
            if (this.openingChosen(input) && this._control.openWhenChosen(this.world, state, input, actions.menuConfirm)) this._rowsPending = true;
            return;
        }
        if (this._rowsPending && this._control.isSpawned(this.world)) this.fillTable();
        if (!this._control.ready(this.world, state)) return;
        input.claimTap();
        if (backPressed(input, actions)) {
            this._control.closeWithSound(this.world, state);
            return;
        }
        const chosen = chosenMenuEntity(this.world, input, actions.menuConfirm), action = enabledMenuButtonOf(this.world, chosen)?.action;
        if (action === MarbleMenuAction.ClosePanel) {
            this._control.closeWithSound(this.world, state);
            return;
        }
        if (action === MarbleMenuAction.StartMarathon) {
            this.start(state, chosen);
            return;
        }
        if (pressedLockedMenuButton(this.world, input)) playMenuSound(this.world, MenuSound.Denied);
        this._control.navigate(this.world, input, actions);
        this.showDetail();
    }

    private openingChosen(input: Input): boolean {
        const chosen = enabledMenuButtonOf(this.world, chosenMenuEntity(this.world, input, this._actions.menuConfirm));
        return chosen?.action === MarbleMenuAction.OpenMarathons && anyMarathonOpen(this._config, this._progress);
    }

    private start(state: MarbleState, chosen: Entity): void {
        const setIndex = this.setIndexOf(chosen);
        if (setIndex === undefined) return;
        this._preferredSet = setIndex;
        playMenuSound(this.world, MenuSound.Confirm);
        this._control.leave(this.world, state);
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

    private focusRow(): boolean {
        this._focusEntity = NULL_ENTITY;
        this._rowButtons.stream(FOCUS_ROWS, WITH_ENTITIES).consume(this.findFocusButton);
        const tree = this.world.resources.tryGet(UiTreeIndex);
        if (tree === undefined || this._focusEntity === NULL_ENTITY || tree.indexOf(this._focusEntity) === NOT_IN_TREE) return false;
        this.world.resources.getOrCreate(UiFocus).focus(this._focusEntity);
        return true;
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
        if (setIndex === undefined) return enabledMenuButtonOf(this.world, focused) === undefined ? NO_TEXT : title.backDetailText;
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

    private readonly findFocusButton = ({entity, cell}: {entity: Entity; cell: CellPlace}): void => {
        if (cell.setIndex === this._focusSet) this._focusEntity = entity;
    };

    private readonly writeDetail = ({label}: {label: UiText}): typeof Unchanged | undefined => {
        if (label.text === this._detail) return Unchanged;
        label.text = this._detail;
        return undefined;
    };
}
