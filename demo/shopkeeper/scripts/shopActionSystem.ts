import {SpriteAnimator} from "@jsengine/engine/animation";
import {INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {closeUiModal, modalContaining, UiEvents, UiInteractable, UiListSelection, UiNumberField, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {Customer, ShopAction, ShopButton, ShopUi} from "./components";
import {askCustomer, AskOutcome, buyStock, openNextDay, refuseCustomer, sellItem, startOver} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {ShopPhase, ShopState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const WALK_CLIP = "walk";
const FIRST_SELECTED = 0;
const SHOP_UI = {shopUi: ShopUi};
const WAITING_CUSTOMERS = {write: {customer: Customer, animator: SpriteAnimator}};
const STAYS = false;
const LEAVES = true;

export class ShopActionSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _customers = this.createEntityQuery([Customer, SpriteAnimator]);
    private _actions!: ProjectInputActions;

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.getOrCreate(Input), actions = this._actions;
        if (input.actionPressed(actions.quit)) {
            this.world.requestQuit();
            return;
        }
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        if (shopUi !== undefined) {
            if (input.actionPressed(actions.sell)) this.press(shopUi.sellButton);
            if (input.actionPressed(actions.ask)) this.press(shopUi.askButton);
            if (input.actionPressed(actions.refuse)) this.press(shopUi.refuseButton);
            if (input.actionPressed(actions.buy)) this.press(shopUi.buyButton);
        }
        const events = this.world.resources.getOrCreate(UiEvents);
        const clicks = events.of("click");
        for (let i = 0; i < clicks.length; i++) {
            if (clicks[i].button === PointerButton.Left) this.press(clicks[i].target);
        }
    }

    private press(button: Entity): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(button) || entityManager.getComponent<UiInteractable>(button, UiInteractable)?.disabled === true) return;
        switch (entityManager.getComponent<ShopButton>(button, ShopButton)?.action) {
            case ShopAction.AcceptOffer:
                this.answerCustomer(customer => {
                    sellItem(this.world, customer.item, customer.offer);
                    return LEAVES;
                });
                break;
            case ShopAction.CounterOffer:
                this.answerCustomer(customer => askCustomer(this.world, customer, this.askedGold(customer)) !== AskOutcome.Raised);
                break;
            case ShopAction.Refuse:
                this.answerCustomer(customer => {
                    refuseCustomer(this.world, customer);
                    return LEAVES;
                });
                break;
            case ShopAction.BuyStock:
                this.buySelected();
                break;
            case ShopAction.NextDay:
                closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
                openNextDay(this.world);
                break;
            case ShopAction.StartOver:
                closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
                startOver(this.world);
                break;
        }
    }

    private answerCustomer(answerReturningLeaves: (customer: Customer) => boolean): void {
        const state = this.world.resources.get(ShopState);
        if (state.phase !== ShopPhase.Haggling) return;
        let leaves = STAYS;
        this._customers.stream(WAITING_CUSTOMERS, INCLUDING_DISABLED).consume(({customer, animator}) => {
            if (customer.leaving || !answerReturningLeaves(customer)) return;
            leaves = LEAVES;
            customer.leaving = true;
            animator.play(WALK_CLIP);
        });
        if (leaves) state.phase = ShopPhase.Leaving;
    }

    private askedGold(customer: Customer): number {
        return this.entityManager.getComponent<UiNumberField>(this.shopUi().ask, UiNumberField)?.value ?? customer.offer;
    }

    private buySelected(): void {
        const selection = this.entityManager.getComponent<UiListSelection>(this.shopUi().stock, UiListSelection);
        const item = selection?.selected[FIRST_SELECTED];
        if (item === undefined) {
            this.world.resources.get(ShopState).message = "Pick an item in the Stock list first.";
            return;
        }
        buyStock(this.world, item);
    }

    private shopUi(): ShopUi {
        return this._shopUi.getSingleton(SHOP_UI, INCLUDING_DISABLED).shopUi;
    }
}
