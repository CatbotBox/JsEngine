import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY, Unchanged} from "@jsengine/engine/core";
import type {Entity, World} from "@jsengine/engine/core";
import {NO_ROW_INDEX, UiInteractable, UiList, UiListLabels, UiListRow, UiNumberField, UiText} from "@jsengine/engine/ui";
import type {UiListLabelProvider} from "@jsengine/engine/ui";
import {Customer, ShopDaySummary, ShopList, ShopListKind, ShopUi} from "./components";
import {daySummaryText, itemName} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";

const SHOP_UI = {shopUi: ShopUi};
const LIST_SIZES = {read: {shopList: ShopList}, write: {list: UiList}};
const ROW_LABELS = {read: {row: UiListRow}, write: {text: UiText}};
const SUMMARIES = {read: {summary: ShopDaySummary}};
const HAGGLING_CUSTOMERS = {read: {customer: Customer}};
const NEXT_CUSTOMER = 1;
const SOLD_OUT = 0;

class ShopListLabels implements UiListLabelProvider {
    public constructor(private readonly _world: World) {
    }

    public labelsRowsOf(list: Entity): boolean {
        const entityManager = this._world.entityManager;
        return entityManager.exists(list) && entityManager.hasComponent(list, ShopList);
    }

    public labelOf(list: Entity, index: number): string {
        const item = this._world.resources.get(ShopConfig).items[index];
        if (item === undefined) return "";
        const kind = this._world.entityManager.getComponent<ShopList>(list, ShopList)?.kind;
        if (kind === ShopListKind.Supplier) return `${item.name}  cost ${item.cost}g`;
        return `${item.name}  x${this._world.resources.get(ShopState).stock[index] ?? SOLD_OUT}  (${item.price}g)`;
    }
}

export class ShopViewSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _lists = this.createEntityQuery([ShopList, UiList]);
    private readonly _rows = this.createEntityQuery([UiListRow, UiText]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _customers = this.createEntityQuery([Customer]);
    private _labels!: ShopListLabels;
    private _haggledCustomer: Entity = NULL_ENTITY;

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
        if (shopUi !== undefined) this.showShop(shopUi, config, state);
        this.labelLists(config);
        this._summaries.stream(SUMMARIES, INCLUDING_DISABLED).consume(({summary}) => this.showText(summary.text, daySummaryText(this.world)));
    }

    private showShop(shopUi: ShopUi, config: ShopConfig, state: ShopState): void {
        const shownCustomer = Math.min(state.customersServed + NEXT_CUSTOMER, config.customersPerDay);
        this.showText(shopUi.status, `Day ${state.day}   Gold ${state.gold}g   Customer ${shownCustomer}/${config.customersPerDay}`);
        this.showText(shopUi.message, state.message);
        const haggling = state.phase === ShopPhase.Haggling;
        if (shopUi.dialogue !== NULL_ENTITY && this.entityManager.isEnabled(shopUi.dialogue) !== haggling) this.entityManager.setEnabledState(shopUi.dialogue, haggling);
        const haggled = haggling ? this.hagglingCustomer() : NULL_ENTITY;
        if (haggled === this._haggledCustomer) return;
        this._haggledCustomer = haggled;
        const customer = this.entityManager.getComponent<Customer>(haggled, Customer);
        if (customer === undefined) return;
        const inStock = (state.stock[customer.item] ?? SOLD_OUT) > SOLD_OUT;
        const name = itemName(this.world, customer.item);
        this.showText(shopUi.request, inStock
            ? `"I'd like a ${name}. I'll pay ${customer.offer}g."`
            : `"I'd like a ${name}... you have none? Never mind."`);
        this.showText(shopUi.acceptButton, ` Sell for ${customer.offer}g `);
        this.setDisabled(shopUi.acceptButton, !inStock);
        this.setDisabled(shopUi.counterButton, !inStock);
        const field = this.entityManager.getComponent<UiNumberField>(shopUi.counterOffer, UiNumberField);
        if (field !== undefined) {
            field.value = customer.offer;
            field.max = config.highestCounterOffer;
        }
    }

    private hagglingCustomer(): Entity {
        let found: Entity = NULL_ENTITY;
        this._customers.stream(HAGGLING_CUSTOMERS, ENTITIES_INCLUDING_DISABLED).consume(({entity, customer}) => {
            if (!customer.leaving) found = entity;
        });
        return found;
    }

    private labelLists(config: ShopConfig): void {
        const rowCount = config.items.length;
        this._lists.stream(LIST_SIZES, INCLUDING_DISABLED).consume(({list}) => {
            if (list.rowCount === rowCount) return Unchanged;
            list.rowCount = rowCount;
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

    private setDisabled(entity: Entity, disabled: boolean): void {
        const interactable = this.entityManager.getComponent<UiInteractable>(entity, UiInteractable);
        if (interactable !== undefined && interactable.disabled !== disabled) interactable.disabled = disabled;
    }

    private showText(entity: Entity, text: string): void {
        const label = this.entityManager.getComponent<UiText>(entity, UiText);
        if (label !== undefined && label.text !== text) label.text = text;
    }
}
