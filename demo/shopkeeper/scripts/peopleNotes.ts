import {stockOf} from "./goods";
import {trustStars} from "./regulars";
import type {GoodsCount, ShopConfig, ShopOrder, ShopPeople, ShopState} from "../generated/resources";

const NONE = 0;
const NOBODY_YET = "No regulars met yet.";
const KNOWN_HEADING = "Trust and favourites";

export function readyUnitsOf(state: ShopState, goods: readonly GoodsCount[]): number {
    return goods.reduce((ready, {item, count}) => ready + Math.min(count, stockOf(state, item)), NONE);
}

function orderNotesOf(config: ShopConfig, state: ShopState, {dueDay, priceGold, goods}: ShopOrder): string[] {
    return [`Order, day ${dueDay}: ${priceGold}g`, ...goods.map(({item, count}) => `  ${config.items[item].name} ${Math.min(count, stockOf(state, item))}/${count}`)];
}

export function peopleNotesOf(config: ShopConfig, people: ShopPeople, state: ShopState): string[] {
    const known = people.regulars.flatMap(({name, likes}, regular) => {
        const notes = state.regulars[regular];
        if (notes?.met !== true) return [];
        return [`${name} ${trustStars(people, notes.trust)} ${notes.awayUntilDay > state.day ? `back day ${notes.awayUntilDay}` : likes.join(" ")}`];
    });
    return [...state.orders.flatMap(order => orderNotesOf(config, state, order)), ...known.length === NONE ? [NOBODY_YET] : [KNOWN_HEADING, ...known]];
}
