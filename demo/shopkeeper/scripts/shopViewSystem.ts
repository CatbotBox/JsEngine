import {commandBufferOf, ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import {Sprite} from "@jsengine/engine/rendering/2d";
import {NO_ROW_INDEX, UiInteractable, UiList, UiListLabels, UiListRow, UiListSelection, UiNumberField, UiSlider, UiText} from "@jsengine/engine/ui";
import type {UiListLabelProvider} from "@jsengine/engine/ui";
import {Customer, ShelfItem, ShopList, ShopListKind, ShopUi, ShopUpgradeDecor} from "./components";
import {hintTextFor} from "./controlHints";
import {difficultyOf} from "./runOptions";
import {customersPerDayOf, restockCostOf} from "./shopEvents";
import {daysText, itemName, kindName, NO_RECORD, openingAskOf, rentDueOn, stockOf} from "./shopRules";
import {todayNewsOf} from "./shopSummary";
import {ShopSystem} from "./shopSystem";
import {ownsUpgrade, shelfCapacityOf, unlockedItemsOf} from "./shopUpgrades";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const SHOP_UI = {shopUi: ShopUi};
const LIST_SIZES = {read: {shopList: ShopList}, write: {list: UiList}};
const ROW_LABELS = {read: {row: UiListRow}, write: {text: UiText}};
const DECOR = {read: {decor: ShopUpgradeDecor}, write: {sprite: Sprite}};
const CLOSED_PHASES: readonly ShopPhase[] = [ShopPhase.DayOver, ShopPhase.Bankrupt, ShopPhase.Won];
const NO_ROWS_SELECTED: readonly number[] = [];
const HAGGLING_CUSTOMERS = {read: {customer: Customer}};
const SHELF_ITEMS = {read: {shelfItem: ShelfItem}, write: {sprite: Sprite}};
const NEXT_CUSTOMER = 1;
const NONE = 0;
const FIRST_SELECTED = 0;
const SHOWN = 1;
const HIDDEN = 0;
const NEWEST_FIRST_OFFSET = 1;
const PATIENCE_MARK = "*";
const LAST_TRY = 1;
const NO_ITEM = -1;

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
        return `${config.items[item].name}  ${stockOf(state, item)}/${shelfCapacityOf(config, state)}  buy ${restockCostOf(config, state, item)}g`;
    }
}

export class ShopViewSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _lists = this.createEntityQuery([ShopList, UiList]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _customers = this.createEntityQuery([Customer]);
    private readonly _shelfItems = this.createEntityQuery([ShelfItem, Sprite]);
    private readonly _decor = this.createEntityQuery([ShopUpgradeDecor, Sprite]);
    private _labels!: ShopListLabels;
    private _shownCustomer: Entity = NULL_ENTITY;
    private _shownDialogue = "";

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
        this.fillShelves(state);
        this.showDecor(state);
    }

    private showStatus(shopUi: ShopUi, state: ShopState): void {
        const difficulty = difficultyOf(this.world), customersPerDay = customersPerDayOf(this.world.resources.get(ShopConfig), state);
        const shownCustomer = Math.min(state.customersServed + NEXT_CUSTOMER, customersPerDay);
        const deedOwned = state.phase === ShopPhase.Won;
        this.showText(shopUi.day, `Day ${state.day}`);
        this.showText(shopUi.gold, `Gold ${state.gold}g`);
        this.showText(shopUi.rent, `Rent ${rentDueOn(difficulty, state.day)}g`);
        this.showText(shopUi.customer, CLOSED_PHASES.includes(state.phase) ? "Closed" : `Customer ${shownCustomer}/${customersPerDay}`);
        this.showText(shopUi.deed, deedOwned ? "Deed owned" : `Deed ${state.gold}/${difficulty.deedGold}g`);
        this.showDeedBar(shopUi.deedBar, deedOwned ? difficulty.deedGold : Math.min(state.gold, difficulty.deedGold), difficulty.deedGold);
        this.showText(shopUi.difficulty, difficulty.name);
        this.showText(shopUi.best, state.bestDays === NO_RECORD ? "" : `Best ${daysText(state.bestDays)}`);
        this.showText(shopUi.message, state.message);
    }

    private showDeedBar(entity: Entity, gold: number, deedGold: number): void {
        const bar = this.entityManager.getComponent<UiSlider>(entity, UiSlider);
        if (bar === undefined) return;
        if (bar.max !== deedGold) bar.max = deedGold;
        if (bar.value !== gold) bar.value = gold;
    }

    private showDialogue(shopUi: ShopUi, config: ShopConfig, state: ShopState): void {
        const haggled = state.phase === ShopPhase.Haggling ? this.hagglingCustomer() : NULL_ENTITY;
        const showsDialogue = haggled !== NULL_ENTITY;
        if (shopUi.dialogue !== NULL_ENTITY && this.entityManager.isEnabled(shopUi.dialogue) !== showsDialogue) {
            commandBufferOf(this.world).setEnabledState(shopUi.dialogue, showsDialogue);
        }
        const customer = this.entityManager.getComponent<Customer>(haggled, Customer);
        if (customer === undefined) {
            this._shownCustomer = NULL_ENTITY;
            return;
        }
        const inStock = stockOf(state, customer.item) > NONE;
        const name = itemName(this.world, customer.item);
        const speech = !inStock
            ? `"No ${name} in stock? Oh well."`
            : customer.reply !== "" ? customer.reply : `"${config.items[customer.item]?.article ?? ""} ${name} for ${customer.offer}g, please."`;
        const speaker = kindName(this.world, customer.kind);
        const request = speaker === "" ? speech : `${speaker}: ${speech}`;
        const lastChance = customer.reply !== "" && customer.patience === LAST_TRY;
        const answers = hintTextFor(config.hints.answers, lastInputDeviceOf(this.world));
        const patience = `${lastChance ? "Last chance!" : `Patience ${PATIENCE_MARK.repeat(customer.patience)}`}   ${answers}`;
        const dialogue = `${request}|${patience}|${inStock}|${customer.offer}`;
        if (haggled === this._shownCustomer && dialogue === this._shownDialogue) return;
        this.limitAsk(shopUi, config, customer, haggled !== this._shownCustomer);
        this._shownCustomer = haggled;
        this._shownDialogue = dialogue;
        this.showText(shopUi.request, request);
        this.showText(shopUi.patience, patience);
        this.showText(shopUi.sellButton, `Sell ${customer.offer}g`);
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
        this.showText(shopUi.stockInfo, shopItem === undefined
            ? `Pick an item to buy.\nShelves hold ${shelfCapacityOf(config, state)} each.`
            : `${shopItem.name}: buy ${restockCostOf(config, state, item)}g\nList price ${shopItem.price}g`);
    }

    private showToday(shopUi: ShopUi): void {
        const news = todayNewsOf(this.world);
        if (this.entityManager.exists(shopUi.today) && this.entityManager.isEnabled(shopUi.today) !== (news !== undefined)) {
            commandBufferOf(this.world).setEnabledState(shopUi.today, news !== undefined);
        }
        if (news === undefined) return;
        this.showText(shopUi.todayEvent, news.title);
        this.showText(shopUi.todayNews, news.text);
    }

    private hagglingCustomer(): Entity {
        let found: Entity = NULL_ENTITY;
        this._customers.stream(HAGGLING_CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({entity, customer}) => {
            if (!customer.leaving) found = entity;
        });
        return found;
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

    private fillShelves(state: ShopState): void {
        this._shelfItems.stream(SHELF_ITEMS, INCLUDING_DISABLED).consume(({shelfItem, sprite}) => {
            const opacity = shelfItem.slot < stockOf(state, shelfItem.item) ? SHOWN : HIDDEN;
            if (sprite.opacity === opacity) return Unchanged;
            sprite.opacity = opacity;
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

    private showDecor(state: ShopState): void {
        this._decor.stream(DECOR, INCLUDING_DISABLED).consume(({decor, sprite}) => {
            const opacity = ownsUpgrade(state, decor.upgrade) ? SHOWN : HIDDEN;
            if (sprite.opacity === opacity) return Unchanged;
            sprite.opacity = opacity;
            return undefined;
        });
    }

    private setDisabled(entity: Entity, disabled: boolean): void {
        const interactable = this.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
        if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
    }

    private showText(entity: Entity, text: string): void {
        const label = this.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }
}
