import {Ease, TweenUiOffset} from "@jsengine/engine/animation";
import {commandBufferOf, INCLUDING_DISABLED} from "@jsengine/engine/core";
import type {Entity, System, SystemCtor} from "@jsengine/engine/core";
import {hintTextFor, lastInputDeviceOf} from "@jsengine/engine/input";
import {Vec2} from "@jsengine/engine/math";
import {formatHudText, showUiNode, UiOffset, writeUiText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {CoachTip, markCoachTipSeen, shopCoachingOf, startTipsOverOnceAllSeen} from "./coaching";
import {ShopDaySummary, ShopUi} from "./components";
import {ShopCustomerSystem} from "./customerSystem";
import {eveningTipOf} from "./eveningTips";
import {loadedSettingsOf} from "./loadedSettings";
import {marketTipOf} from "./marketSummary";
import {marketCostOf, restockCostOf} from "./market";
import {listPriceOf, missingGoodsOf, NO_ITEM, supplierCostOf} from "./goods";
import {NO_MANNER, priceMannerOf} from "./manners";
import {NO_REGULAR} from "./regulars";
import {difficultyOf} from "./runOptions";
import {ShopActionSystem} from "./shopActionSystem";
import {customersPerDayOf, isQuiet} from "./shopEvents";
import {itemName, rentDueOn} from "./shopRules";
import {ShopSystem} from "./shopSystem";
import {ShopTouchLayoutSystem} from "./touchLayoutSystem";
import {slideEndOrPlace} from "./touchPlace";
import {canHaggle, wantsGoods} from "./visitForms";
import {ShopConfig, ShopPeople, ShopPhase, ShopSettings, ShopStance, ShopState, VisitForm, Wince} from "../generated/resources";
import type {Visit} from "../generated/resources";

const SHOP_UI = {shopUi: ShopUi};
const DAY_SUMMARY = {summary: ShopDaySummary};
const NONE = 0;
const CUSTOMERS_LEFT_FOR_RENT_TIP = 2;
const NO_VALUES: HudValues = {};
const OPEN_PHASES: readonly ShopPhase[] = [ShopPhase.Waiting, ShopPhase.Arriving, ShopPhase.Haggling, ShopPhase.Leaving];

const SUMMARY_TIPS: readonly CoachTip[] = [CoachTip.Evening, CoachTip.Market, CoachTip.Rumour];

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
    private _shownTip: CoachTip | undefined;
    private _tipsWereOff = false;

    override updateAfter(): readonly SystemCtor<System>[] {
        return [...super.updateAfter(), ShopActionSystem, ShopCustomerSystem, ShopTouchLayoutSystem];
    }

    protected onCreate(): void {
        this.requireResourceForUpdate(ShopConfig);
        this.requireResourceForUpdate(ShopState);
        this.requireResourceForUpdate(ShopSettings);
    }

    onUpdate(): void {
        const {tips} = loadedSettingsOf(this.world);
        if (tips && this._tipsWereOff) startTipsOverOnceAllSeen(this.world);
        this._tipsWereOff = !tips;
        const state = this.world.resources.get(ShopState);
        if (state.phase === ShopPhase.Title) {
            this._unfinished.clear();
            this._shownTip = undefined;
            return;
        }
        const shown = tips ? this.tipToShow(this.fittingTips(state)) : undefined;
        const text = shown === undefined ? "" : this.textOf(shown);
        const inSummary = shown !== undefined && SUMMARY_TIPS.includes(shown.tip);
        this.showInShop(inSummary ? undefined : shown?.tip, text);
        const summary = this._summaries.tryGetSingleton(DAY_SUMMARY, INCLUDING_DISABLED)?.summary;
        if (summary === undefined) return;
        const tip = inSummary ? text : this.usualTipOf(state.phase);
        showUiNode(this.world, summary.tip, tip !== "");
        writeUiText(this.world, summary.tip, tip);
    }

    private usualTipOf(phase: ShopPhase): string {
        if (phase === ShopPhase.Morning) return marketTipOf(this.world);
        return phase === ShopPhase.DayOver ? eveningTipOf(this.world) : "";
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
        if (state.phase === ShopPhase.Morning) return [{tip: CoachTip.Market, values: NO_VALUES}];
        if (state.phase === ShopPhase.DayOver) return [{tip: CoachTip.Evening, values: NO_VALUES}, ...isQuiet(state.rumour) ? [] : [{tip: CoachTip.Rumour, values: NO_VALUES}]];
        if (!OPEN_PHASES.includes(state.phase)) return [];
        const config = this.world.resources.get(ShopConfig), fitting: FittingTip[] = [];
        const visit = state.phase === ShopPhase.Haggling && !state.customerAnswered ? state.customer?.visit : undefined;
        const wantedItem = visit === undefined || !wantsGoods(visit) ? NO_ITEM : missingGoodsOf(state, visit.goods)[NONE]?.item ?? NO_ITEM;
        if (visit !== undefined) {
            if (visit.wince === Wince.Shown) fitting.push({tip: CoachTip.Wince, values: NO_VALUES});
            else if (visit.reply !== "" && canHaggle(visit) && visit.form !== VisitForm.Seller) fitting.push({tip: CoachTip.Reply, values: NO_VALUES});
            fitting.push(...this.visitTips(config, visit));
            const rushCost = restockCostOf(config, state, wantedItem);
            if (wantedItem !== NO_ITEM && state.gold >= rushCost) {
                fitting.push({tip: CoachTip.Rush, values: {item: itemName(this.world, wantedItem), cost: rushCost, usual: marketCostOf(config, state, wantedItem)}});
            }
            if (wantedItem === NO_ITEM && visit.reply === "" && visit.form === VisitForm.Single) {
                fitting.push({tip: CoachTip.Offer, values: {offer: visit.offer, price: listPriceOf(config, visit.goods)}}, {tip: CoachTip.Ask, values: NO_VALUES});
            }
        }
        const customersLeft = customersPerDayOf(config, this.world.resources.get(ShopPeople), state) - state.customersServed;
        if (customersLeft <= CUSTOMERS_LEFT_FOR_RENT_TIP) fitting.push({tip: CoachTip.Rent, values: {rent: rentDueOn(difficultyOf(this.world), state.day)}});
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

    private showInShop(tipOrUndefined: CoachTip | undefined, text: string): void {
        const shopUi = this._shopUi.tryGetSingleton(SHOP_UI, INCLUDING_DISABLED)?.shopUi;
        if (shopUi === undefined) return;
        showUiNode(this.world, shopUi.coach, tipOrUndefined !== undefined);
        if (tipOrUndefined === undefined) {
            this._shownTip = undefined;
            return;
        }
        writeUiText(this.world, shopUi.coachText, text);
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
