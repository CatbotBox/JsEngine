import {SpriteAnimator} from "@jsengine/engine/animation";
import {INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {closeUiModal, modalContaining, UiEvents, UiInteractable, UiListSelection, UiNumberField, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {Customer, ShopAction, ShopButton, ShopUi} from "./components";
import {buyStock, itemName, openNextDay, sellItem} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {ShopPhase, ShopState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const WALK_CLIP = "walk";
const FIRST_SELECTED = 0;
const SHOP_UI = {shopUi: ShopUi};
const WAITING_CUSTOMERS = {write: {customer: Customer, animator: SpriteAnimator}};

export class ShopActionSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _customers = this.createEntityQuery([Customer, SpriteAnimator]);
    private _actions!: ProjectInputActions;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        if (this.world.resources.getOrCreate(Input).actionPressed(this._actions.quit)) {
            this.world.requestQuit();
            return;
        }
        const clicks = this.world.resources.getOrCreate(UiEvents).of("click");
        for (let i = 0; i < clicks.length; i++) {
            if (clicks[i].button === PointerButton.Left) this.press(clicks[i].target);
        }
    }

    private press(button: Entity): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(button) || entityManager.getComponent<UiInteractable>(button, UiInteractable)?.disabled === true) return;
        const action = entityManager.getComponent<ShopButton>(button, ShopButton)?.action;
        if (action === ShopAction.AcceptOffer) this.answerCustomer(customer => this.sell(customer, customer.offer));
        else if (action === ShopAction.CounterOffer) this.answerCustomer(customer => this.counter(customer));
        else if (action === ShopAction.Refuse) this.answerCustomer(customer => this.refuse(customer));
        else if (action === ShopAction.BuyStock) this.buySelected();
        else if (action === ShopAction.NextDay) {
            closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
            openNextDay(this.world);
        }
    }

    private answerCustomer(answer: (customer: Customer) => void): void {
        const state = this.world.resources.get(ShopState);
        if (state.phase !== ShopPhase.Haggling) return;
        this._customers.stream(WAITING_CUSTOMERS, INCLUDING_DISABLED).consume(({customer, animator}) => {
            if (customer.leaving) return;
            answer(customer);
            customer.leaving = true;
            animator.play(WALK_CLIP);
        });
        state.phase = ShopPhase.Leaving;
    }

    private sell(customer: Customer, priceGold: number): void {
        sellItem(this.world, customer.item, priceGold);
    }

    private counter(customer: Customer): void {
        const offer = this.entityManager.getComponent<UiNumberField>(this.shopUi().counterOffer, UiNumberField)?.value ?? customer.offer;
        if (offer <= customer.highestPrice) {
            this.sell(customer, offer);
            return;
        }
        this.world.resources.get(ShopState).message = `"${offer}g for ${itemName(this.world, customer.item)}? No thanks." The customer leaves.`;
    }

    private refuse(customer: Customer): void {
        this.world.resources.get(ShopState).message = `You turned down the offer for ${itemName(this.world, customer.item)}.`;
    }

    private buySelected(): void {
        const selection = this.entityManager.getComponent<UiListSelection>(this.shopUi().supplier, UiListSelection);
        const item = selection?.selected[FIRST_SELECTED];
        if (item === undefined) {
            this.world.resources.get(ShopState).message = "Pick an item in the Supplier list first.";
            return;
        }
        buyStock(this.world, item);
    }

    private shopUi(): ShopUi {
        return this._shopUi.getSingleton(SHOP_UI, INCLUDING_DISABLED).shopUi;
    }
}
