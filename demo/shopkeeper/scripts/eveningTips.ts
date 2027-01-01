import type {World} from "@jsengine/engine/core";
import {formatHudText} from "@jsengine/engine/ui";
import {goodsTally, unitsIn} from "./goods";
import {readyUnitsOf} from "./peopleNotes";
import {difficultyOf} from "./runOptions";
import {customersLostToGossip} from "./shopEvents";
import {itemName, rentDueOn} from "./shopRules";
import {specialTomorrow} from "./specialDays";
import {crowdLineOf, fairCrowdOn} from "./townFair";
import {ShopConfig, ShopPeople, ShopState} from "../generated/resources";

const NONE = 0;
const NEXT_DAY = 1;
const TOMORROW = "Tomorrow ";

export function eveningTipOf(world: World): string {
    const state = world.resources.get(ShopState), config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), tips = config.eveningTips;
    const {risePerDayGold, lateFromDay, lateRisePerDayGold, lateWarningDays} = difficultyOf(world).rent, lateRise = risePerDayGold + lateRisePerDayGold;
    if (state.day >= lateFromDay) return formatHudText(tips.rentClimbs, {rise: lateRise});
    if (state.day >= lateFromDay - lateWarningDays) return formatHudText(tips.rentWillClimb, {day: lateFromDay, rise: lateRise});
    const {asks, stormedOut, sentAway, missed, deliveryGold} = state.today, rent = rentDueOn(difficultyOf(world), state.day + NEXT_DAY);
    if (state.gold < rent) return formatHudText(tips.rentAhead, {gold: state.gold, rent});
    const special = specialTomorrow(people, state);
    if (special !== undefined) return `${TOMORROW}${special.letter}`;
    const due = state.orders.find(({dueDay}) => dueDay === state.day + NEXT_DAY);
    if (due !== undefined) return formatHudText(tips.orderDue, {day: due.dueDay, goods: goodsTally(config, due.goods), gold: due.priceGold, ready: readyUnitsOf(state, due.goods), count: unitsIn(due.goods)});
    const crowd = fairCrowdOn(people, state, state.day + NEXT_DAY);
    if (crowd !== undefined) return formatHudText(people.fair.tomorrow, {line: crowdLineOf(config, people, crowd)});
    const fewer = customersLostToGossip(config, state);
    if (fewer > NONE) return formatHudText(tips.stormedOut, {count: stormedOut, fewer});
    const missedSales = missed.reduce((total, count) => total + count, NONE);
    if (missedSales > NONE) return formatHudText(tips.missedSales, {count: missedSales, item: itemName(world, missed.indexOf(Math.max(...missed)))});
    if (deliveryGold > NONE) return formatHudText(tips.rushed, {gold: deliveryGold});
    if (asks === NONE && state.salesToday > NONE) return tips.neverAsked;
    return sentAway > NONE ? formatHudText(tips.sentAway, {count: sentAway}) : tips.wellRun;
}
