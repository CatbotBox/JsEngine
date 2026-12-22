import {SpriteAnimator} from "@jsengine/engine/animation";
import {INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity} from "@jsengine/engine/core";
import {Input, PointerButton} from "@jsengine/engine/input";
import {clampedNumber, closeUiModal, modalContaining, UiEvents, UiFocus, UiInteractable, UiListSelection, UiNumberField, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {Customer, ShopAction, ShopButton, ShopDaySummary, ShopUi} from "./components";
import {menuStepOf, NO_MENU_STEP} from "./menuInput";
import {shopRunRequestsOf} from "./runRequests";
import {askCustomer, AskOutcome, buyStock, openNextDay, refuseCustomer, sellItem, startNewShop} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {ShopConfig, ShopPhase, ShopState} from "../generated/config";
import {projectInputActionsOf} from "../generated/inputActions";
import type {ProjectInputActions} from "../generated/inputActions";

const WALK_CLIP = "walk";
const FIRST_SELECTED = 0;
const SHOP_UI = {shopUi: ShopUi};
const DAY_SUMMARY = {summary: ShopDaySummary};
const WAITING_CUSTOMERS = {write: {customer: Customer, animator: SpriteAnimator}};
const STAYS = false;
const LEAVES = true;
const LOWER = -1;
const HIGHER = 1;
const FIRST_ITEM = 0;
const LAST_OFFSET = 1;
const SUMMARY_BUTTON_COUNT = 2;

export class ShopActionSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _customers = this.createEntityQuery([Customer, SpriteAnimator]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private _actions!: ProjectInputActions;
    private _highlightedSummaryButton: Entity = NULL_ENTITY;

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
        if (this.world.resources.get(ShopState).paused) return;
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, INCLUDING_DISABLED)?.summary;
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        if (summary !== undefined) this.runSummary(input, summary);
        else if (shopUi !== undefined) this.runShopKeys(input, shopUi);
        const events = this.world.resources.getOrCreate(UiEvents);
        const clicks = events.of("click");
        for (let i = 0; i < clicks.length; i++) {
            if (clicks[i].button === PointerButton.Left) this.press(clicks[i].target);
        }
    }

    private runShopKeys(input: Input, shopUi: ShopUi): void {
        const actions = this._actions;
        if (input.actionPressed(actions.sell)) this.press(shopUi.sellButton);
        if (input.actionPressed(actions.ask)) this.press(shopUi.askButton);
        if (input.actionPressed(actions.refuse)) this.press(shopUi.refuseButton);
        if (input.actionPressed(actions.buy)) this.press(shopUi.buyButton);
        if (input.actionPressed(actions.askLess)) this.press(shopUi.askLessButton);
        if (input.actionPressed(actions.askMore)) this.press(shopUi.askMoreButton);
        if (input.actionPressed(actions.previousItem)) this.pickItem(shopUi, LOWER);
        if (input.actionPressed(actions.nextItem)) this.pickItem(shopUi, HIGHER);
    }

    private runSummary(input: Input, summary: ShopDaySummary): void {
        const actions = this._actions, focus = this.world.resources.getOrCreate(UiFocus);
        if (summary.button !== this._highlightedSummaryButton && this.entityManager.exists(summary.button)) {
            focus.focus(summary.button);
            this._highlightedSummaryButton = summary.button;
        }
        const steps = menuStepOf(this.world, actions.navigateLeft, actions.navigateRight) + menuStepOf(this.world, actions.navigateUp, actions.navigateDown);
        if (steps % SUMMARY_BUTTON_COUNT !== NO_MENU_STEP) focus.focus(focus.focused === summary.button ? summary.backButton : summary.button);
        if (input.actionPressed(actions.confirm)) this.press(focus.focused === summary.backButton ? summary.backButton : summary.button);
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
            case ShopAction.AskLess:
                this.stepAsk(LOWER);
                break;
            case ShopAction.AskMore:
                this.stepAsk(HIGHER);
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
                startNewShop(this.world, this.world.resources.get(ShopState).difficulty);
                break;
            case ShopAction.BackToTitle:
                closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
                shopRunRequestsOf(this.world).returnToTitle = true;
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

    private stepAsk(direction: number): void {
        if (this.world.resources.get(ShopState).phase !== ShopPhase.Haggling) return;
        const field = this.entityManager.getComponent<UiNumberField>(this.shopUi().ask, UiNumberField);
        if (field === undefined) return;
        const stepGold = this.world.resources.get(ShopConfig).haggle.askStepGold;
        const value = clampedNumber(field.value + direction * stepGold, field);
        if (field.value !== value) field.value = value;
    }

    private pickItem(shopUi: ShopUi, direction: number): void {
        const selection = this.entityManager.getComponent<UiListSelection>(shopUi.stock, UiListSelection);
        if (selection === undefined) return;
        const lastItem = this.world.resources.get(ShopConfig).items.length - LAST_OFFSET;
        const current = selection.selected[FIRST_SELECTED];
        const item = current === undefined ? FIRST_ITEM : Math.min(lastItem, Math.max(FIRST_ITEM, current + direction));
        selection.selected = [item];
        selection.anchor = item;
        selection.cursor = item;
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
