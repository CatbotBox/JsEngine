import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor, World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {NO_ROW_INDEX, UiBox, UiButton, UiInteractable, UiList, UiListLabels, UiListRow, UiListSelection, UiNumberField, UiSize, UiText} from "@jsengine/engine/ui";
import type {UiListLabelProvider} from "@jsengine/engine/ui";
import {Customer, ShopList, ShopListKind, ShopUi} from "./components";
import {GoldCounter} from "./goldCounter";
import {hagglingCustomerIn} from "./hagglingCustomer";
import {difficultyOf} from "./runOptions";
import {customersPerDayOf, isRushOrder, NO_ITEM, restockCostOf, usualRestockCostOf} from "./shopEvents";
import {daysText, itemName, kindName, NO_RECORD, openingAskOf, rentDueOn, stockOf} from "./shopRules";
import {todayNewsOf} from "./shopSummary";
import {ShopActionSystem} from "./shopActionSystem";
import {ShopSystem} from "./shopSystem";
import {shelfCapacityOf, unlockedItemsOf} from "./shopUpgrades";
import {setUiShown, showUiText} from "./uiWrites";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const SHOP_UI = {shopUi: ShopUi};
const LIST_SIZES = {read: {shopList: ShopList}, write: {list: UiList}};
const ROW_LABELS = {read: {row: UiListRow}, write: {text: UiText}};
const CLOSED_PHASES: readonly ShopPhase[] = [ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const NO_ROWS_SELECTED: readonly number[] = [];
const NEXT_CUSTOMER = 1;
const NONE = 0;
const FIRST_SELECTED = 0;
const FULL = 1;
const PULSE_STATES = 2;
const NEWEST_FIRST_OFFSET = 1;
const PATIENCE_LEFT = "♥";
const PATIENCE_LOST = "♡";
const LAST_TRY = 1;
const BUY_LABEL = " Buy 1 ";

function patienceHeartsOf({patience, startingPatience}: Readonly<Customer>): string {
    return PATIENCE_LEFT.repeat(patience) + PATIENCE_LOST.repeat(Math.max(NONE, startingPatience - patience));
}

class ShopListLabels implements UiListLabelProvider {
    public constructor(private readonly _world: World) {
    }

    public labelsRowsOf(list: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(list) && entityManager.hasComponent(list, ShopList);
    }

    public rowCountOf(kind: ShopListKind): number {
        const config = this._world.resources.get(ShopConfig), state = this._world.resources.get(ShopState);
        return kind === ShopListKind.Ledger ? state.ledger.length : unlockedItemsOf(config, state).length;
    }

    public labelOf(list: Entity, index: number): string {
        const state = this._world.resources.get(ShopState);
        const kind = this._world.entityManager.getComponent<ShopList>(list, ShopList)?.kind;
        if (kind === ShopListKind.Ledger) return state.ledger[state.ledger.length - NEWEST_FIRST_OFFSET - index] ?? "";
        const config = this._world.resources.get(ShopConfig), item = unlockedItemsOf(config, state)[index];
        if (item === undefined) return "";
        const verb = isRushOrder(config, state, item) ? "rush" : "buy";
        return `${config.items[item].name}  ${stockOf(state, item)}/${shelfCapacityOf(config, state)}  ${verb} ${restockCostOf(config, state, item)}g`;
    }
}

export class ShopViewSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _lists = this.createEntityQuery([ShopList, UiList]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _customers = this.createEntityQuery([Customer]);
    private readonly _gold = new GoldCounter();
    private _labels!: ShopListLabels;
    private _shownCustomer: Entity = NULL_ENTITY;
    private _shownDialogue = "";
    private _phase: ShopPhase = ShopPhase.Title;
    private readonly _restingForegrounds = new Map<Entity, TextColor>();
    private _goldForeground: TextColor | undefined;
    private _ownedMs = NONE;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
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
        const haggled = state.phase === ShopPhase.Haggling ? hagglingCustomerIn(this._customers) : NULL_ENTITY;
        const showsDialogue = haggled !== NULL_ENTITY;
        setUiShown(this.world, shopUi.dialogue, showsDialogue);
        const customer = this.entityManager.getComponent<Customer>(haggled, Customer);
        if (customer === undefined) {
            this._shownCustomer = NULL_ENTITY;
            return;
        }
        const inStock = stockOf(state, customer.item) > NONE;
        const name = itemName(this.world, customer.item);
        const speech = !inStock
            ? `"No ${name}? I'd pay ${customer.offer}g."`
            : customer.reply !== "" ? customer.reply : `"${config.items[customer.item]?.article ?? ""} ${name} for ${customer.offer}g, please."`;
        const speaker = kindName(this.world, customer.kind);
        const request = speaker === "" ? speech : `${speaker}: ${speech}`;
        const lastChance = customer.reply !== "" && customer.patience === LAST_TRY;
        const patience = lastChance ? `Last chance! ${PATIENCE_LEFT}` : `Patience ${patienceHeartsOf(customer)}`;
        const dialogue = `${request}|${patience}|${inStock}|${customer.offer}`;
        if (haggled === this._shownCustomer && dialogue === this._shownDialogue) return;
        this.limitAsk(shopUi, config, customer, haggled !== this._shownCustomer);
        this._shownCustomer = haggled;
        this._shownDialogue = dialogue;
        showUiText(this.world, shopUi.request, request);
        showUiText(this.world, shopUi.patience, patience);
        showUiText(this.world, shopUi.sellButton, `Sell ${customer.offer}g`);
        this.setDisabled(shopUi.sellButton, !inStock);
        this.setDisabled(shopUi.askButton, !inStock);
        this.setDisabled(shopUi.askLessButton, !inStock);
        this.setDisabled(shopUi.askMoreButton, !inStock);
    }

    private limitAsk(shopUi: ShopUi, config: ShopConfig, customer: Customer, newCustomer: boolean): void {
        const field = this.entityManager.getComponent<UiNumberField>(shopUi.ask, UiNumberField);
        if (field === undefined) return;
        field.min = customer.offer;
        field.max = config.haggle.highestAsk;
        if (newCustomer) field.value = openingAskOf(config, customer);
        else if (field.value < customer.offer) field.value = customer.offer + config.haggle.askStepGold;
    }

    private showStockInfo(shopUi: ShopUi, config: ShopConfig, state: ShopState): void {
        const row = this.entityManager.getComponent<UiListSelection>(shopUi.stock, UiListSelection)?.selected[FIRST_SELECTED] ?? NO_ITEM;
        const item = unlockedItemsOf(config, state)[row] ?? NO_ITEM, shopItem = config.items[item];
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
