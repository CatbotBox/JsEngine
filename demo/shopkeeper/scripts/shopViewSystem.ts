import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {NO_ROW_INDEX, UiBox, UiButton, UiInteractable, UiList, UiListLabels, UiListRow, UiListSelection, UiNumberField, UiSize, UiText} from "@jsengine/engine/ui";
import type {UiListLabelProvider} from "@jsengine/engine/ui";
import {ShopHintText, ShopList, ShopListKind, ShopUi} from "./components";
import type {ShopHintKind} from "./components";
import {obstacleOf, openingAskOf} from "./dealRules";
import {GoldCounter} from "./goldCounter";
import {stockOf} from "./goods";
import {peopleNotesOf} from "./peopleNotes";
import {pickedItemIn} from "./pickedItem";
import {difficultyOf} from "./runOptions";
import {customersPerDayOf, isRushOrder, restockCostOf, usualRestockCostOf} from "./shopEvents";
import {daysText, NO_RECORD, rentDueOn} from "./shopRules";
import {todayNewsOf} from "./shopSummary";
import {ShopActionSystem} from "./shopActionSystem";
import {ShopSystem} from "./shopSystem";
import {isItemUnlocked, shelfCapacityOf, soldItemsOf} from "./shopUpgrades";
import {setUiShown, showUiText} from "./uiWrites";
import {canHaggle, canLook} from "./visitForms";
import {answersFor, patienceOf, requestOf, visitNoteOf} from "./visitView";
import {ShopConfig, ShopPeople, ShopPhase, ShopState, VisitForm} from "../generated/config";
import type {Visit} from "../generated/config";

const SHOP_UI = {shopUi: ShopUi};
const LIST_SIZES = {read: {shopList: ShopList}, write: {list: UiList}};
const ROW_LABELS = {read: {row: UiListRow}, write: {text: UiText}};
const CLOSED_PHASES: readonly ShopPhase[] = [ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const NO_ROWS_SELECTED: readonly number[] = [];
const NEXT_CUSTOMER = 1;
const NONE = 0;
const FULL = 1;
const PULSE_STATES = 2;
const NEWEST_FIRST_OFFSET = 1;
const BUY_LABEL = " Buy 1 ";

class ShopListLabels implements UiListLabelProvider {
    public constructor(private readonly _world: World) {
    }

    public labelsRowsOf(list: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(list) && entityManager.hasComponent(list, ShopList);
    }

    public rowCountOf(kind: ShopListKind): number {
        const config = this._world.resources.get(ShopConfig), state = this._world.resources.get(ShopState);
        switch (kind) {
            case ShopListKind.Ledger:
                return state.ledger.length;
            case ShopListKind.People:
                return this.peopleNotes().length;
            default:
                return soldItemsOf(config, state).length;
        }
    }

    public labelOf(list: Entity, index: number): string {
        const state = this._world.resources.get(ShopState);
        const kind = this._world.entityManager.getComponent<ShopList>(list, ShopList)?.kind;
        if (kind === ShopListKind.Ledger) return state.ledger[state.ledger.length - NEWEST_FIRST_OFFSET - index] ?? "";
        if (kind === ShopListKind.People) return this.peopleNotes()[index] ?? "";
        const config = this._world.resources.get(ShopConfig), item = soldItemsOf(config, state)[index];
        if (item === undefined) return "";
        if (!isItemUnlocked(config, state, item)) return `${config.items[item].name}  ${stockOf(state, item)}/${shelfCapacityOf(config, state)}  no supplier`;
        const verb = isRushOrder(config, state, item) ? "rush" : "buy";
        return `${config.items[item].name}  ${stockOf(state, item)}/${shelfCapacityOf(config, state)}  ${verb} ${restockCostOf(config, state, item)}g`;
    }

    private peopleNotes(): string[] {
        return peopleNotesOf(this._world.resources.get(ShopConfig), this._world.resources.get(ShopPeople), this._world.resources.get(ShopState));
    }
}

export class ShopViewSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _lists = this.createEntityQuery([ShopList, UiList]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _gold = new GoldCounter();
    private _labels!: ShopListLabels;
    private _shownVisit: Visit | undefined;
    private _haggled = false;
    private _phase: ShopPhase = ShopPhase.Title;
    private readonly _restingForegrounds = new Map<Entity, TextColor>();
    private _goldForeground: TextColor | undefined;
    private _ownedMs = NONE;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopPeople);
        this.requireResourceForUpdate(ShopState);
        this._labels = new ShopListLabels(this.world);
        this.world.resources.getOrCreate(UiListLabels).add(this._labels);
    }

    protected override onDestroy(): void {
        this.world.resources.tryGet(UiListLabels)?.remove(this._labels);
    }

    onUpdate(): void {
        const config = this.world.resources.get(ShopConfig), state = this.world.resources.get(ShopState);
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        if (shopUi !== undefined) {
            this.showStatus(shopUi, state);
            this.showDialogue(shopUi, config, state);
            this.showStockInfo(shopUi, config, state);
            this.showToday(shopUi);
        }
        this.labelLists();
    }

    private showStatus(shopUi: ShopUi, state: ShopState): void {
        const difficulty = difficultyOf(this.world), customersPerDay = customersPerDayOf(this.world.resources.get(ShopConfig), state);
        const shownCustomer = Math.min(state.customersServed + NEXT_CUSTOMER, customersPerDay);
        const shownGold = this.countedGold(state);
        showUiText(this.world, shopUi.day, `Day ${state.day}`);
        this.showGold(shopUi.gold, shownGold);
        showUiText(this.world, shopUi.rent, `Rent ${rentDueOn(difficulty, state.day)}g`);
        showUiText(this.world, shopUi.customer, CLOSED_PHASES.includes(state.phase) ? "Closed" : `Customer ${shownCustomer}/${customersPerDay}`);
        this.showDeed(shopUi, state, shownGold);
        showUiText(this.world, shopUi.difficulty, difficulty.name);
        showUiText(this.world, shopUi.best, state.bestDays === NO_RECORD ? "" : `Best ${daysText(state.bestDays)}`);
        showUiText(this.world, shopUi.message, state.message);
    }

    private countedGold(state: ShopState): number {
        const config = this.world.resources.get(ShopConfig).goldCounter, opening = this._phase === ShopPhase.Title;
        this._phase = state.phase;
        if (opening) this._gold.snapTo(state.gold);
        return this._gold.follow(state.gold, this.elapsedMs(state), config);
    }

    private elapsedMs(state: ShopState): number {
        return state.paused ? NONE : this.world.time.deltaTimeMs;
    }

    private showGold(entity: Entity, shownGold: number): void {
        const label = this.entityManager.getComponent<UiText>(entity, UiText), config = this.world.resources.get(ShopConfig).goldCounter;
        if (label === undefined) return;
        this._goldForeground ??= label.foreground;
        const foreground = !this._gold.flashes(config) ? this._goldForeground : this._gold.gained ? config.gainForeground : config.spendForeground;
        if (label.foreground !== foreground) label.foreground = foreground;
        showUiText(this.world, entity, `Gold ${shownGold}g`);
    }

    private showDeed(shopUi: ShopUi, state: ShopState, shownGold: number): void {
        const deedGold = difficultyOf(this.world).deedGold, owned = state.phase === ShopPhase.Won, colors = this.world.resources.get(ShopConfig).deedBar;
        this._ownedMs = owned ? this._ownedMs + this.elapsedMs(state) : NONE;
        showUiText(this.world, shopUi.deed, owned ? "Deed owned!" : `Deed ${shownGold}/${deedGold}g`);
        const track = this.entityManager.getComponent<UiSize>(shopUi.deedBar, UiSize), size = this.entityManager.getComponent<UiSize>(shopUi.deedFill, UiSize);
        const fill = this.entityManager.getComponent<UiBox>(shopUi.deedFill, UiBox);
        if (track === undefined || size === undefined || fill === undefined) return;
        const width = track.width * (owned ? FULL : Math.min(FULL, shownGold / deedGold));
        if (size.width !== width) size.width = width;
        const pulses = owned && this._ownedMs < colors.celebrationMs && Math.floor(this._ownedMs / colors.pulseMs) % PULSE_STATES === NONE;
        const background = pulses ? colors.celebrationFill : owned || shownGold >= deedGold ? colors.readyFill : colors.fill;
        if (fill.background !== background) fill.background = background;
    }

    private showDialogue(shopUi: ShopUi, config: ShopConfig, state: ShopState): void {
        const visit = state.phase === ShopPhase.Haggling && !state.customerAnswered ? state.customer?.visit : undefined;
        setUiShown(this.world, shopUi.dialogue, visit !== undefined);
        if (visit === undefined) {
            this._shownVisit = undefined;
            return;
        }
        const people = this.world.resources.get(ShopPeople), pickedItem = pickedItemIn(this.world, shopUi.stock), haggles = canHaggle(visit);
        const note = visitNoteOf(config, people, state, visit, pickedItem), answers = answersFor(config, state, visit, pickedItem);
        this.limitAsk(shopUi, config, state, visit);
        showUiText(this.world, shopUi.request, requestOf(config, people, state, visit));
        showUiText(this.world, shopUi.patience, patienceOf(visit));
        setUiShown(this.world, shopUi.patience, visit.form !== VisitForm.Collect);
        showUiText(this.world, shopUi.note, note.text);
        this.warn(shopUi.note, UiText, note.warns);
        showUiText(this.world, shopUi.sellButton, answers.take);
        showUiText(this.world, shopUi.askButton, answers.ask);
        this.showAnswersHint(shopUi.answersHint, answers.hint, note.warns);
        setUiShown(this.world, shopUi.askStepper, haggles);
        setUiShown(this.world, shopUi.askButton, haggles);
        setUiShown(this.world, shopUi.lookButton, canLook(visit));
        const canAsk = obstacleOf(config, state, visit, visit.limit) === undefined;
        this.setDisabled(shopUi.sellButton, haggles || visit.form === VisitForm.Collect ? obstacleOf(config, state, visit, visit.offer) !== undefined : stockOf(state, pickedItem) === NONE);
        for (const button of [shopUi.askButton, shopUi.askLessButton, shopUi.askMoreButton]) this.setDisabled(button, !canAsk);
    }

    private showAnswersHint(entity: Entity, kind: ShopHintKind, crowded: boolean): void {
        setUiShown(this.world, entity, !crowded);
        const hint = this.entityManager.getComponent<ShopHintText>(entity, ShopHintText);
        if (hint !== undefined && hint.hint !== kind) hint.hint = kind;
    }

    private limitAsk(shopUi: ShopUi, config: ShopConfig, state: ShopState, visit: Visit): void {
        const field = this.entityManager.getComponent<UiNumberField>(shopUi.ask, UiNumberField), haggles = canHaggle(visit), begins = visit !== this._shownVisit || haggles !== this._haggled;
        this._shownVisit = visit;
        this._haggled = haggles;
        if (field === undefined || !haggles) return;
        const buying = visit.form === VisitForm.Seller, step = config.haggle.askStepGold;
        const min = buying ? step : visit.offer, max = buying ? visit.offer : config.haggle.highestAsk;
        if (field.min !== min) field.min = min;
        if (field.max !== max) field.max = max;
        if (begins) field.value = openingAskOf(config, state, this.world.resources.get(ShopPeople), visit);
        else if (buying && field.value > visit.offer) field.value = Math.max(step, visit.offer - step);
        else if (!buying && field.value < visit.offer) field.value = visit.offer + step;
    }

    private showStockInfo(shopUi: ShopUi, config: ShopConfig, state: ShopState): void {
        const item = pickedItemIn(this.world, shopUi.stock), shopItem = config.items[item];
        const cost = restockCostOf(config, state, item), rushed = isRushOrder(config, state, item);
        showUiText(this.world, shopUi.stockInfo, shopItem === undefined
            ? `Pick an item to buy.\nShelves hold ${shelfCapacityOf(config, state)} each.`
            : rushed ? `Rush price ${cost}g, not ${usualRestockCostOf(config, state, item)}g\nList price ${shopItem.price}g`
                : `${shopItem.name}: buy ${cost}g\nList price ${shopItem.price}g`);
        this.warn(shopUi.stockInfo, UiText, rushed);
        showUiText(this.world, shopUi.buyButton, rushed ? ` Rush 1 for ${cost}g ` : BUY_LABEL);
        this.warn(shopUi.buyButton, UiButton, rushed);
    }

    private warn(entity: Entity, styled: typeof UiText | typeof UiButton, warned: boolean): void {
        const style = this.entityManager.getComponent<UiText | UiButton>(entity, styled);
        if (style === undefined) return;
        const resting = this._restingForegrounds.get(entity) ?? style.foreground;
        this._restingForegrounds.set(entity, resting);
        const foreground = warned ? this.world.resources.get(ShopConfig).rush.foreground : resting;
        if (style.foreground !== foreground) style.foreground = foreground;
    }

    private showToday(shopUi: ShopUi): void {
        const news = todayNewsOf(this.world);
        setUiShown(this.world, shopUi.today, news !== undefined);
        if (news === undefined) return;
        showUiText(this.world, shopUi.todayEvent, news.title);
        showUiText(this.world, shopUi.todayNews, news.text);
    }

    private labelLists(): void {
        this._lists.stream(LIST_SIZES, ENTITIES_INCLUDING_DISABLED).consume(({entity, shopList, list}) => {
            const rowCount = this._labels.rowCountOf(shopList.kind);
            if (list.rowCount === rowCount) return Unchanged;
            list.rowCount = rowCount;
            if (shopList.kind === ShopListKind.Stock) this.clearSelection(entity);
            return undefined;
        });
        this._rows.stream(ROW_LABELS, INCLUDING_DISABLED).consume(({row, text}) => {
            if (row.index === NO_ROW_INDEX || !this._labels.labelsRowsOf(row.list)) return Unchanged;
            const label = this._labels.labelOf(row.list, row.index);
            if (text.text === label) return Unchanged;
            text.text = label;
            return undefined;
        });
    }

    private clearSelection(list: Entity): void {
        const selection = this.entityManager.getComponent<UiListSelection>(list, UiListSelection);
        if (selection === undefined || selection.selected.length === NONE) return;
        selection.selected = NO_ROWS_SELECTED;
        selection.anchor = NO_ROW_INDEX;
        selection.cursor = NO_ROW_INDEX;
    }

    private setDisabled(entity: Entity, disabled: boolean): void {
        const interactable = this.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
        if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
    }
}
