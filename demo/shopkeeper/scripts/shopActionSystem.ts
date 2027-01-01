import {SpriteAnimator} from "@jsengine/engine/animation";
import {ENTITIES_INCLUDING_DISABLED, INCLUDING_DISABLED, NULL_ENTITY} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {quitWhereOffered} from "@jsengine/engine/hostWindow";
import {Input, PointerButton} from "@jsengine/engine/input";
import type {InputAction} from "@jsengine/engine/input";
import {wrappedIndex} from "@jsengine/engine/math";
import {clampedNumber, closeUiModal, modalContaining, UiEvents, UiFocus, UiInteractable, UiListSelection, UiNumberField, UiTabs, WITHOUT_CANCEL} from "@jsengine/engine/ui";
import {GameMenu, MenuStep} from "@jsengine/engine/ui/gameMenu";
import {Customer, ShopAction, ShopButton, ShopDaySummary, ShopUi, ShopUpgradeButton} from "./components";
import {ShopCustomerSystem} from "./customerSystem";
import {DealOutcome} from "./dealEnds";
import {askCustomer, lookAtGoods, obstacleOf, refuseCustomer, suggestItem, takeOffer} from "./dealRules";
import {NO_ITEM} from "./goods";
import {ShopPage, shopRunRequestsOf} from "./runRequests";
import {pickedItemIn} from "./pickedItem";
import {buyStock, buyUpgrade, openNextDay, openShop, startNewShop, UpgradeOutcome} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {availableUpgradesOf, soldItemsOf, unlockedItemsOf} from "./shopUpgrades";
import {awaitsAdvice} from "./visitForms";
import {ShopConfig, ShopPhase, ShopState} from "../generated/resources";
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
const STOCK_TAB = 0;
const LAST_OFFSET = 1;
const NO_GUARD = 0;
const UPGRADE_BUTTONS = {read: {upgradeButton: ShopUpgradeButton}};

function pressedOverModal(input: Input, action: InputAction): boolean {
    return input.actionPressed(action) || input.events.some(event => event.type === "keyDown" && !event.repeat && input.isActionEvent(event, action));
}

function leavesAfter(outcome: DealOutcome): boolean {
    return outcome === DealOutcome.Agreed || outcome === DealOutcome.WalkedOut;
}

export class ShopActionSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _customers = this.createEntityQuery([Customer, SpriteAnimator]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _upgradeButtons = this.createEntityQuery([ShopUpgradeButton]);
    private readonly _summaryMenu = new GameMenu(this, ShopButton);
    private _actions!: ProjectInputActions;
    private _repeatGuardMs = NO_GUARD;
    private _coveredGuardMs = NO_GUARD;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopCustomerSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopState);
        this._actions = projectInputActionsOf(this.world);
    }

    onUpdate(): void {
        const input = this.world.resources.getOrCreate(Input), actions = this._actions;
        if (input.actionPressed(actions.quit)) {
            quitWhereOffered(this.world);
            return;
        }
        const {paused, phase} = this.world.resources.get(ShopState);
        if (paused) return;
        if (phase === ShopPhase.Auction || shopRunRequestsOf(this.world).page !== ShopPage.None) {
            this._coveredGuardMs = this.world.resources.get(ShopConfig).repeatGuardMs;
            return;
        }
        this._repeatGuardMs = Math.max(NO_GUARD, this._repeatGuardMs - this.world.time.deltaTimeMs);
        this._coveredGuardMs = Math.max(NO_GUARD, this._coveredGuardMs - this.world.time.deltaTimeMs);
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, ENTITIES_INCLUDING_DISABLED);
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        if (summary !== undefined) this.runSummary(input, summary.summary, summary.entity);
        else this.runShop(input, shopUi);
    }

    private runShop(input: Input, shopUiOrUndefined: ShopUi | undefined): void {
        if (shopUiOrUndefined !== undefined) this.runShopKeys(input, shopUiOrUndefined);
        for (const {button, target} of this.world.resources.getOrCreate(UiEvents).of("click")) if (button === PointerButton.Left) this.press(target);
    }

    private runShopKeys(input: Input, shopUi: ShopUi): void {
        const actions = this._actions;
        if (input.actionPressed(actions.sell)) this.press(shopUi.sellButton);
        if (input.actionPressed(actions.ask)) this.press(shopUi.askButton);
        if (input.actionPressed(actions.refuse)) this.press(shopUi.refuseButton);
        if (input.actionPressed(actions.buy)) this.press(shopUi.buyButton);
        if (input.actionPressed(actions.askLess)) this.press(shopUi.askLessButton);
        if (input.actionPressed(actions.askMore)) this.press(shopUi.askMoreButton);
        if (input.actionPressed(actions.look)) this.press(shopUi.lookButton);
        if (input.actionPressed(actions.nextTab)) this.showTab(shopUi, wrappedIndex(this.shownTab(shopUi) + HIGHER, this.tabCount(shopUi)));
        if (input.actionPressed(actions.previousItem)) this.pickItem(shopUi, LOWER);
        if (input.actionPressed(actions.nextItem)) this.pickItem(shopUi, HIGHER);
    }

    private runSummary(input: Input, summary: ShopDaySummary, summaryRoot: Entity): void {
        const actions = this._actions, menu = this._summaryMenu, isNew = menu.root !== summaryRoot;
        menu.adopt(summaryRoot);
        if (isNew || menu.focusedButton() === undefined) menu.focus((_, entity) => entity === summary.button);
        if (this._coveredGuardMs > NO_GUARD) return;
        if (pressedOverModal(input, actions.menuBack)) {
            if (menu.backsOutThrough(ShopAction.BackToTitle)) this.press(summary.backButton);
            return;
        }
        if (menu.run() !== undefined) this.press(menu.chosen);
        else if (pressedOverModal(input, actions.navigateLeft)) this.stepAside(MenuStep.Previous);
        else if (pressedOverModal(input, actions.navigateRight)) this.stepAside(MenuStep.Next);
    }

    private stepAside(step: MenuStep): void {
        this._summaryMenu.step(step, ({action}) => action !== ShopAction.BuyUpgrade);
    }

    private press(button: Entity): void {
        const entityManager = this.entityManager;
        if (!entityManager.exists(button) || entityManager.getComponent<UiInteractable>(button, UiInteractable)?.disabled === true) return;
        switch (entityManager.getComponent<ShopButton>(button, ShopButton)?.action) {
            case ShopAction.AcceptOffer:
                this.answerCustomer(customer => leavesAfter(this.takeOrSuggest(customer)));
                break;
            case ShopAction.CounterOffer:
                this.answerCustomer(customer => leavesAfter(this.ask(customer)));
                break;
            case ShopAction.Look:
                this.answerCustomer(customer => leavesAfter(lookAtGoods(this.world, customer)));
                break;
            case ShopAction.AskLess:
                this.stepAsk(LOWER);
                break;
            case ShopAction.AskMore:
                this.stepAsk(HIGHER);
                break;
            case ShopAction.Refuse:
                this.answerCustomer(customer => leavesAfter(refuseCustomer(this.world, customer)));
                break;
            case ShopAction.BuyStock:
                this.buySelected();
                break;
            case ShopAction.BuyUpgrade:
                this.buyRowOn(button);
                break;
            case ShopAction.NextDay:
                closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
                openNextDay(this.world);
                this._repeatGuardMs = this.world.resources.get(ShopConfig).repeatGuardMs;
                break;
            case ShopAction.OpenShop:
                if (this._repeatGuardMs > NO_GUARD) break;
                closeUiModal(this.world, modalContaining(this.world, button), WITHOUT_CANCEL);
                openShop(this.world);
                break;
            case ShopAction.SendToFair:
                shopRunRequestsOf(this.world).page = ShopPage.FairLot;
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

    private takeOrSuggest(customer: Customer): DealOutcome {
        const visit = this.world.resources.get(ShopState).customer?.visit;
        if (visit !== undefined && awaitsAdvice(visit)) return suggestItem(this.world, customer, pickedItemIn(this.world, this.shopUi().stock));
        return takeOffer(this.world, customer);
    }

    private ask(customer: Customer): DealOutcome {
        const state = this.world.resources.get(ShopState), visit = state.customer?.visit;
        const askGold = this.entityManager.getComponent<UiNumberField>(this.shopUi().ask, UiNumberField)?.value;
        if (visit === undefined || askGold === undefined) return DealOutcome.Impossible;
        const obstacle = obstacleOf(this.world.resources.get(ShopConfig), state, visit, askGold);
        if (obstacle !== undefined) state.message = obstacle;
        return askCustomer(this.world, customer, askGold);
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
        this.showTab(shopUi, STOCK_TAB);
        const lastRow = soldItemsOf(this.world.resources.get(ShopConfig), this.world.resources.get(ShopState)).length - LAST_OFFSET;
        const current = selection.selected[FIRST_SELECTED];
        const row = current === undefined ? FIRST_ITEM : Math.min(lastRow, Math.max(FIRST_ITEM, current + direction));
        selection.selected = [row];
        selection.anchor = row;
        selection.cursor = row;
    }

    private shownTab(shopUi: ShopUi): number {
        return this.entityManager.getComponent<UiTabs>(shopUi.inventory, UiTabs)?.active ?? STOCK_TAB;
    }

    private tabCount(shopUi: ShopUi): number {
        return this.entityManager.getComponent<UiTabs>(shopUi.inventory, UiTabs)?.titles.length ?? HIGHER;
    }

    private showTab(shopUi: ShopUi, tab: number): void {
        const tabs = this.entityManager.getComponent<UiTabs>(shopUi.inventory, UiTabs);
        if (tabs !== undefined && tabs.active !== tab) tabs.active = tab;
    }

    private buySelected(): void {
        const item = pickedItemIn(this.world, this.shopUi().stock);
        if (item === NO_ITEM) {
            this.world.resources.get(ShopState).message = "Pick an item in the Stock list first.";
            return;
        }
        buyStock(this.world, item);
    }

    private buyRowOn(button: Entity): void {
        const slot = this.entityManager.getComponent<ShopUpgradeButton>(button, ShopUpgradeButton)?.slot;
        if (slot === undefined) return;
        const config = this.world.resources.get(ShopConfig), state = this.world.resources.get(ShopState);
        if (state.phase === ShopPhase.Morning) buyStock(this.world, unlockedItemsOf(config, state)[slot] ?? NO_ITEM);
        else this.buyUpgradeIn(slot, config, state);
    }

    private buyUpgradeIn(slot: number, config: ShopConfig, state: ShopState): void {
        const upgrade = availableUpgradesOf(config, state)[slot];
        if (this._repeatGuardMs > NO_GUARD || upgrade === undefined || buyUpgrade(this.world, upgrade) !== UpgradeOutcome.Bought) return;
        this._repeatGuardMs = config.repeatGuardMs;
        const shownRows = Math.min(availableUpgradesOf(config, state).length, this._upgradeButtons.entityCountIncludingDisabled());
        if (slot < shownRows) return;
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, INCLUDING_DISABLED)?.summary;
        this.world.resources.getOrCreate(UiFocus).focus(this.upgradeButtonAt(shownRows - LAST_OFFSET) ?? summary?.button ?? NULL_ENTITY);
    }

    private upgradeButtonAt(slot: number): Entity | undefined {
        let found: Entity | undefined;
        this._upgradeButtons.stream(UPGRADE_BUTTONS, ENTITIES_INCLUDING_DISABLED).consume(({entity, upgradeButton}) => {
            if (upgradeButton.slot === slot) found = entity;
        });
        return found;
    }

    private shopUi(): ShopUi {
        return this._shopUi.getSingleton(SHOP_UI, INCLUDING_DISABLED).shopUi;
    }
}
