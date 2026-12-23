import {Ease, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf, INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {lastInputDeviceOf} from "@jsengine/engine/input";
import {Vec2} from "@jsengine/engine/math";
import {formatHudText, UiOffset} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {CoachTip, markCoachTipSeen, shopCoachingOf} from "./coaching";
import {ShopDaySummary, ShopUi} from "./components";
import {hintTextFor} from "./controlHints";
import {ShopCustomerSystem} from "./customerSystem";
import {eveningTipOf} from "./eveningTips";
import {listPriceOf, missingGoodsOf, NO_ITEM, stockOf, supplierCostOf} from "./goods";
import {NO_MANNER, priceMannerOf} from "./manners";
import {NO_REGULAR} from "./regulars";
import {difficultyOf} from "./runOptions";
import {ShopActionSystem} from "./shopActionSystem";
import {customersPerDayOf, restockCostOf, usualRestockCostOf} from "./shopEvents";
import {itemName, rentDueOn} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {unlockedItemsOf} from "./shopUpgrades";
import {ShopTouchLayoutSystem} from "./touchLayoutSystem";
import {slideEndOrPlace} from "./touchPlace";
import {setUiShown, showUiText} from "./uiWrites";
import {canHaggle, sellsGoods} from "./visitForms";
import {ShopConfig, ShopPeople, ShopPhase, ShopStance, ShopState, VisitForm, Wince} from "../generated/config";
import type {Visit} from "../generated/config";

const SHOP_UI = {shopUi: ShopUi};
const DAY_SUMMARY = {summary: ShopDaySummary};
const NONE = 0;
const CUSTOMERS_LEFT_FOR_RENT_TIP = 2;
const NO_VALUES: HudValues = {};
const OPEN_PHASES: readonly ShopPhase[] = [ShopPhase.Waiting, ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving];

const FORM_TIPS: Readonly<Partial<Record<VisitForm, CoachTip>>> = {
    [VisitForm.Lot]: CoachTip.Lot,
    [VisitForm.Seller]: CoachTip.Seller,
    [VisitForm.Advice]: CoachTip.Advice,
    [VisitForm.Order]: CoachTip.Order,
    [VisitForm.Collect]: CoachTip.Collect,
};

interface FittingTip {
    readonly tip: CoachTip;
    readonly values: HudValues;
}

export class ShopCoachSystem extends ShopSystem {
    private readonly _shopUi = this.createEntityQuery([ShopUi]);
    private readonly _summaries = this.createEntityQuery([ShopDaySummary]);
    private readonly _unfinished = new Set<CoachTip>();
    private _restockItem = NO_ITEM;
    private _shownTip: CoachTip | undefined;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem, ShopCustomerSystem, ShopTouchLayoutSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
    }

    onUpdate(): void {
        const state = this.world.resources.get(ShopState);
        if (state.phase === ShopPhase.Title) {
            this._unfinished.clear();
            this._shownTip = undefined;
            return;
        }
        const shown = shopCoachingOf(this.world).on ? this.tipToShow(this.fittingTips(state)) : undefined;
        const text = shown === undefined ? "" : this.textOf(shown);
        this.showInShop(shown?.tip === CoachTip.Evening ? undefined : shown?.tip, text);
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, INCLUDING_DISABLED)?.summary;
        if (summary === undefined) return;
        setUiShown(this.world, summary.tip, state.phase === ShopPhase.DayOver);
        showUiText(this.world, summary.tip, shown?.tip === CoachTip.Evening ? text : eveningTipOf(this.world));
    }

    private textOf({tip, values}: FittingTip): string {
        return formatHudText(hintTextFor(this.world.resources.get(ShopConfig).coaching.lines[tip], lastInputDeviceOf(this.world)), values);
    }

    private tipToShow(fitting: readonly FittingTip[]): FittingTip | undefined {
        for (const tip of this._unfinished) {
            if (!fitting.some(each => each.tip === tip)) this._unfinished.delete(tip);
        }
        const seen = shopCoachingOf(this.world).seen;
        const shown = fitting.find(({tip}) => this._unfinished.has(tip) || !seen.has(tip));
        if (shown === undefined || this._unfinished.has(shown.tip)) return shown;
        this._unfinished.add(shown.tip);
        markCoachTipSeen(this.world, shown.tip);
        if (shown.tip === CoachTip.Reply) markCoachTipSeen(this.world, CoachTip.Ask);
        return shown;
    }

    private fittingTips(state: ShopState): FittingTip[] {
        if (state.phase === ShopPhase.DayOver) return [{tip: CoachTip.Evening, values: NO_VALUES}];
        if (!OPEN_PHASES.includes(state.phase)) return [];
        const config = this.world.resources.get(ShopConfig), fitting: FittingTip[] = [];
        const visit = state.phase === ShopPhase.Haggling && !state.customerAnswered ? state.customer?.visit : undefined;
        const wantedItem = visit === undefined || !sellsGoods(visit) ? NO_ITEM : missingGoodsOf(state, visit.goods)[NONE]?.item ?? NO_ITEM;
        const restock = this.restockTip(config, state);
        if (visit !== undefined) {
            if (visit.wince === Wince.Shown) fitting.push({tip: CoachTip.Wince, values: NO_VALUES});
            else if (visit.reply !== "" && canHaggle(visit) && visit.form !== VisitForm.Seller) fitting.push({tip: CoachTip.Reply, values: NO_VALUES});
            fitting.push(...this.visitTips(config, visit));
            const rushCost = restockCostOf(config, state, wantedItem);
            if (wantedItem !== NO_ITEM && state.gold >= rushCost) {
                fitting.push({tip: CoachTip.Rush, values: {item: itemName(this.world, wantedItem), cost: rushCost, usual: usualRestockCostOf(config, state, wantedItem)}});
            }
            if (wantedItem === NO_ITEM && visit.reply === "" && visit.form === VisitForm.Single) {
                fitting.push({tip: CoachTip.Offer, values: {offer: visit.offer, price: listPriceOf(config, visit.goods)}}, {tip: CoachTip.Ask, values: NO_VALUES});
            }
        }
        const customersLeft = customersPerDayOf(config, state) - state.customersServed;
        if (customersLeft <= CUSTOMERS_LEFT_FOR_RENT_TIP) fitting.push({tip: CoachTip.Rent, values: {rent: rentDueOn(difficultyOf(this.world), state.day)}});
        if (restock !== undefined && wantedItem === NO_ITEM) fitting.push(restock);
        return fitting;
    }

    private visitTips(config: ShopConfig, visit: Visit): FittingTip[] {
        const people = this.world.resources.get(ShopPeople), formTip = FORM_TIPS[visit.form];
        const formTips = formTip === undefined ? [] : [{tip: formTip, values: {usual: supplierCostOf(config, visit.goods), day: visit.dueDay}}];
        const regularTips = visit.regular === NO_REGULAR ? [] : [{tip: CoachTip.Regular, values: {name: people.regulars[visit.regular].name}}];
        if (visit.form !== VisitForm.Single && visit.form !== VisitForm.Lot) return [...formTips, ...regularTips];
        const mixedTips = visit.temper === NO_MANNER ? [] : [{tip: CoachTip.Mixed, values: NO_VALUES}];
        const mannerTips = priceMannerOf(people, visit).stance === ShopStance.Rest ? [] : [{tip: CoachTip.Manner, values: NO_VALUES}];
        return [...formTips, ...regularTips, ...mixedTips, ...mannerTips];
    }

    private restockTip(config: ShopConfig, state: ShopState): FittingTip | undefined {
        if (!this._unfinished.has(CoachTip.Restock)) {
            this._restockItem = unlockedItemsOf(config, state).find(item => stockOf(state, item) === NONE) ?? NO_ITEM;
        }
        const item = this._restockItem, cost = restockCostOf(config, state, item);
        if (item === NO_ITEM || stockOf(state, item) > NONE || state.gold < cost) return undefined;
        return {tip: CoachTip.Restock, values: {item: itemName(this.world, item), cost}};
    }

    private showInShop(tipOrUndefined: CoachTip | undefined, text: string): void {
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        if (shopUi === undefined) return;
        setUiShown(this.world, shopUi.coach, tipOrUndefined !== undefined);
        if (tipOrUndefined === undefined) {
            this._shownTip = undefined;
            return;
        }
        showUiText(this.world, shopUi.coachText, text);
        if (tipOrUndefined !== this._shownTip) this.slideIn(shopUi.coach);
        this._shownTip = tipOrUndefined;
    }

    private slideIn(coach: Entity): void {
        const offset = this.world.entityManager.getComponent<UiOffset>(coach, UiOffset), {slideMs, slideUnits} = this.world.resources.get(ShopConfig).coaching;
        if (offset === undefined) return;
        const {x, y} = slideEndOrPlace(offset, this.world.entityManager.getComponent<TweenUiOffset>(coach, TweenUiOffset));
        const resting = Vec2.alloc(x, y), start = Vec2.alloc(x - slideUnits, y);
        TweenUiOffset.start(commandBufferOf(this.world), coach, resting, slideMs, {ease: Ease.QuadOut, from: start});
    }
}
