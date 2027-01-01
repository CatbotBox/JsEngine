import type {World} from "@jsengine/engine/core";
import type {TextColor} from "@jsengine/engine/rendering";
import {formatHudText} from "@jsengine/engine/ui";
import {goodsTally, stockOf, unitsIn} from "./goods";
import {marketCostOf, MarketPrice, marketPriceOf, usualCostOf} from "./market";
import {readyUnitsOf} from "./peopleNotes";
import {difficultyOf} from "./runOptions";
import {rumourLineOf} from "./rumours";
import {rentDueOn} from "./shopRules";
import {alignedGold} from "./shopSummary";
import type {DaySummary, SummaryRow} from "./shopSummary";
import {shelfCapacityOf, unlockedItemsOf} from "./shopUpgrades";
import {specialToday} from "./specialDays";
import {crowdLineOf, fairCrowdOn, lotOnShelfOf} from "./townFair";
import {ShopConfig, ShopPeople, ShopState} from "../generated/resources";
import type {ShopOrder} from "../generated/resources";

const LINE_BREAK = "\n";
const TODAY = "Today ";

function orderLineOf(config: ShopConfig, state: ShopState, {dueDay, priceGold, goods}: ShopOrder): string {
    return formatHudText(config.eveningTips.orderDue, {day: dueDay, gold: priceGold, goods: goodsTally(config, goods), ready: readyUnitsOf(state, goods), count: unitsIn(goods)});
}

export function orderLinesOf(config: ShopConfig, state: ShopState): string {
    return state.orders.map(order => orderLineOf(config, state, order)).join(LINE_BREAK);
}

export function marketSummaryOf(world: World): DaySummary {
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), state = world.resources.get(ShopState), difficulty = difficultyOf(world), {market} = config;
    const figures = formatHudText(market.figures, {gold: state.gold, rent: rentDueOn(difficulty, state.day), capacity: shelfCapacityOf(config, state)});
    return {
        title: formatHudText(market.title, {day: state.day, difficulty: difficulty.name}),
        text: [figures, rumourLineOf(config, people, state)].filter(line => line !== "").join(LINE_BREAK),
        buttonLabel: market.openLabel,
    };
}

export function marketTipOf(world: World): string {
    const config = world.resources.get(ShopConfig), people = world.resources.get(ShopPeople), state = world.resources.get(ShopState), today = specialToday(people, state), crowd = fairCrowdOn(people, state, state.day);
    if (today !== undefined) return `${TODAY}${today.letter}`;
    return crowd === undefined ? "" : formatHudText(people.fair.today, {line: crowdLineOf(config, people, crowd)});
}

export function fairLabelOf(config: ShopConfig, people: ShopPeople, state: ShopState): string {
    const lot = lotOnShelfOf(config, people, state);
    return lot === undefined ? people.fair.sendLot : formatHudText(people.fair.lotSet, {goods: goodsTally(config, [lot]), gold: lot.lowestGold});
}

export function marketRowsOf(config: ShopConfig, state: ShopState): SummaryRow[] {
    const {market} = config, items = unlockedItemsOf(config, state), capacity = shelfCapacityOf(config, state), costs = alignedGold(items.map(item => marketCostOf(config, state, item)));
    const marks: Readonly<Record<MarketPrice, string>> = {[MarketPrice.Cheap]: market.cheapMark, [MarketPrice.Usual]: "", [MarketPrice.Dear]: market.dearMark};
    const foregrounds: Readonly<Record<MarketPrice, TextColor | undefined>> = {[MarketPrice.Cheap]: market.cheapForeground, [MarketPrice.Usual]: undefined, [MarketPrice.Dear]: market.dearForeground};
    return items.map((item, row) => {
        const {name, price} = config.items[item], marketPrice = marketPriceOf(config, state, item), stock = stockOf(state, item);
        const text = formatHudText(market.row, {name, stock, capacity, usual: usualCostOf(config, item), price});
        return {
            choice: item,
            text: ` ${costs[row]}  ${text}${marks[marketPrice]}`,
            available: stock < capacity && state.gold >= marketCostOf(config, state, item),
            foreground: foregrounds[marketPrice],
        };
    });
}
