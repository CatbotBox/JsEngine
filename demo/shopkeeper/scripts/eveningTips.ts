import type {World} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import {goodsTally, unitsIn} from "./goods";
import {readyUnitsOf} from "./peopleNotes";
import {difficultyOf} from "./runOptions";
import {itemName, rentDueOn} from "./shopRules";
import {ShopConfig, ShopState} from "../generated/config";

const NONE = 0;
const NEXT_DAY = 1;

export function eveningTipOf(world: World): string {
    const state = world.resources.get(ShopState), config = world.resources.get(ShopConfig), tips = config.eveningTips;
    const {risePerDayGold, lateFromDay, lateRisePerDayGold, lateWarningDays} = difficultyOf(world).rent, lateRise = risePerDayGold + lateRisePerDayGold;
    if (state.day >= lateFromDay) return formatHudText(tips.rentClimbs, {rise: lateRise});
    if (state.day >= lateFromDay - lateWarningDays) return formatHudText(tips.rentWillClimb, {day: lateFromDay, rise: lateRise});
    const {asks, stormedOut, sentAway, missed, rushGold} = state.today, rent = rentDueOn(difficultyOf(world), state.day + NEXT_DAY);
    if (state.gold < rent) return formatHudText(tips.rentAhead, {gold: state.gold, rent});
    const due = state.orders.find(({dueDay}) => dueDay === state.day + NEXT_DAY);
    if (due !== undefined) return formatHudText(tips.orderDue, {goods: goodsTally(config, due.goods), gold: due.priceGold, ready: readyUnitsOf(state, due.goods), count: unitsIn(due.goods)});
    if (state.newsHeard !== "") return state.newsHeard;
    const missedSales = missed.reduce((total, count) => total + count, NONE);
    if (missedSales > NONE) return formatHudText(tips.missedSales, {count: missedSales, item: itemName(world, missed.indexOf(Math.max(...missed)))});
    if (rushGold > NONE) return formatHudText(tips.rushed, {gold: rushGold});
    if (stormedOut > NONE) return formatHudText(tips.stormedOut, {count: stormedOut});
    if (asks === NONE && state.salesToday > NONE) return tips.neverAsked;
    return sentAway > NONE ? formatHudText(tips.sentAway, {count: sentAway}) : tips.wellRun;
}
