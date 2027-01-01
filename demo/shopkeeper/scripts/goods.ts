import {CONFIG_FILE} from "./configFile";
import {GoodsCount} from "../generated/resources";
import type {ShopConfig, ShopState} from "../generated/resources";

export const NO_ITEM = -1;

const UNCOUNTED = "some";
const NONE = 0;
const ONE = 1;
const FIRST_LETTER = 0;
const LIST_GAP = ", ";
const LAST_GAP = " and ";

type Goods = readonly Readonly<GoodsCount>[];

export function itemNamed(config: ShopConfig, name: string): number {
    return config.items.findIndex(item => item.name === name);
}

export function requireItemNamed(config: ShopConfig, name: string, owner: string): number {
    const item = itemNamed(config, name);
    if (item === NO_ITEM) throw new Error(`${owner} names "${name}", which is not in the items of ${CONFIG_FILE}`);
    return item;
}

export function goodsCountOf(item: number, count = ONE): GoodsCount {
    return Object.assign(new GoodsCount(), {item, count});
}

export function unitsIn(goods: Goods): number {
    return goods.reduce((total, {count}) => total + count, NONE);
}

export function countOf(goods: Goods, item: number): number {
    return goods.reduce((total, each) => each.item === item ? total + each.count : total, NONE);
}

export function totalOver(goods: Goods, goldOfOne: (item: number) => number): number {
    return goods.reduce((total, {item, count}) => total + goldOfOne(item) * count, NONE);
}

export function listPriceOf(config: ShopConfig, goods: Goods): number {
    return totalOver(goods, item => config.items[item]?.price ?? NONE);
}

export function supplierCostOf(config: ShopConfig, goods: Goods): number {
    return totalOver(goods, item => config.items[item]?.cost ?? NONE);
}

export function stockOf(state: ShopState, item: number): number {
    return state.stock[item] ?? NONE;
}

export function missingGoodsOf(state: ShopState, goods: Goods): GoodsCount[] {
    return goods.filter(({item, count}) => stockOf(state, item) < count).map(({item, count}) => goodsCountOf(item, count - stockOf(state, item)));
}

export function isMissingAtCounter(state: ShopState, item: number): boolean {
    return stockOf(state, item) < countOf(state.counterGoods, item);
}

export function hasGoods(state: ShopState, goods: Goods): boolean {
    return missingGoodsOf(state, goods).length === NONE;
}

export function stockChangedBy(stock: readonly number[], goods: Goods, sign: number): number[] {
    return stock.map((count, item) => count + sign * countOf(goods, item));
}

function joinedWithAnd(parts: readonly string[]): string {
    return parts.length <= ONE ? parts.join() : `${parts.slice(NONE, -ONE).join(LIST_GAP)}${LAST_GAP}${parts[parts.length - ONE]}`;
}

export function goodsPhrase(config: ShopConfig, goods: Goods): string {
    const parts = goods.map(({item, count}) => {
        const {name, article, plural} = config.items[item];
        return count === ONE ? `${article} ${name}` : `${count} ${plural}`;
    });
    return joinedWithAnd(parts);
}

export function wantedList(config: ShopConfig, names: readonly string[]): string {
    return joinedWithAnd(names.map(name => config.items[itemNamed(config, name)]).map(({name, article, plural}) => article === UNCOUNTED ? name : plural));
}

export function goodsTally(config: ShopConfig, goods: Goods): string {
    return goods.map(({item, count}) => count === ONE ? config.items[item].name : `${count} ${config.items[item].plural}`).join(LIST_GAP);
}

export function capitalized(text: string): string {
    return text.charAt(FIRST_LETTER).toUpperCase() + text.slice(ONE);
}
