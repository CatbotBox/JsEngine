import type {Random} from "@jsengine/engine/math";
import {formatHudText} from "@jsengine/engine/ui";
import type {HudValues} from "@jsengine/engine/ui";
import {capitalized, goodsPhrase, listPriceOf} from "./goods";
import {pickedOf} from "./picking";
import type {ShopConfig, ShopPeople, ShopState, Visit} from "../generated/resources";

const NONE = 0;
const NO_VALUES: HudValues = {};

export function wordsFor(config: ShopConfig, visit: Readonly<Visit>, template: string, extraValues: HudValues = NO_VALUES): string {
    const goods = goodsPhrase(config, visit.goods);
    return formatHudText(template, {goods, Goods: capitalized(goods), offer: visit.offer, list: listPriceOf(config, visit.goods), day: visit.dueDay, ...extraValues});
}

export function freshTemplate(people: ShopPeople, state: ShopState, templates: readonly string[], random: Random): string {
    const unheard = templates.filter(template => !state.recentWords.includes(template)), template = pickedOf(unheard.length === NONE ? templates : unheard, random);
    state.recentWords = [...state.recentWords, template].slice(-people.rememberedWords);
    return template;
}
