import type {Random} from "@jsengine/engine/math";
import {formatHudText} from "@jsengine/engine/ui";
import {NO_ITEM} from "./goods";
import {happens} from "./picking";
import {NO_REGULAR} from "./regulars";
import {isQuiet, quietNews, rolledNewsFor} from "./shopEvents";
import {DayNews} from "../generated/resources";
import type {ShopConfig, ShopPeople, ShopState} from "../generated/resources";

const NEXT_DAY = 1;
const MOST_ROLLS = 20;

function isSameNews(left: Readonly<DayNews>, right: Readonly<DayNews>): boolean {
    return left.event === right.event && left.demandItem === right.demandItem;
}

function copyOf({event, demandItem}: Readonly<DayNews>): DayNews {
    return Object.assign(new DayNews(), {event, demandItem});
}

function rolledRumourOf(config: ShopConfig, people: ShopPeople, state: ShopState, random: Random): DayNews {
    const day = state.day + NEXT_DAY;
    if (day < config.rumours.fromDay) return quietNews();
    if (happens(config.rumours.trueChance, random)) return copyOf(state.tomorrow);
    for (let roll = 0; roll < MOST_ROLLS; roll++) {
        const news = rolledNewsFor(config, people, state, day, random);
        if (!isSameNews(news, state.tomorrow)) return news;
    }
    return copyOf(state.tomorrow);
}

export function spreadRumour(config: ShopConfig, people: ShopPeople, state: ShopState, random: Random): void {
    if (state.rumourRegular === NO_REGULAR) state.rumour = rolledRumourOf(config, people, state, random);
}

export function hearFromRegular(state: ShopState, regular: number): void {
    state.rumour = copyOf(state.tomorrow);
    state.rumourRegular = regular;
}

export function forgetRumour(state: ShopState): void {
    state.rumour = quietNews();
    state.rumourRegular = NO_REGULAR;
}

export function newsPhraseOf({dailyEvents, items, rumours}: ShopConfig, {event, demandItem}: Readonly<DayNews>): string {
    const values = {event: dailyEvents[event]?.name ?? "", item: items[demandItem]?.name ?? ""};
    if (values.event === "") return demandItem === NO_ITEM ? rumours.nothing : formatHudText(rumours.wanted, values);
    return formatHudText(demandItem === NO_ITEM ? rumours.event : rumours.both, values);
}

export function rumourLineOf(config: ShopConfig, people: ShopPeople, state: ShopState): string {
    if (isQuiet(state.rumour)) return "";
    return `${people.regulars[state.rumourRegular]?.name ?? config.rumours.heading}: ${newsPhraseOf(config, state.rumour)}`;
}

export function rumourVerdictOf({rumours}: ShopConfig, {event, demandItem, rumour}: ShopState): string {
    if (isQuiet(rumour)) return "";
    return isSameNews(rumour, Object.assign(new DayNews(), {event, demandItem})) ? rumours.cameTrue : rumours.wasWrong;
}
