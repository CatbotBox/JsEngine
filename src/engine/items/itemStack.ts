import type {Int} from "../scene/fieldTypeAliases";

export const NO_KIND = "";
export const NO_ITEM_ID = "";
export const NO_MAKER = "";
export const LOWEST_TIER = 1;

const NONE = 0;

export class ItemStack {
    public kind = NO_KIND;
    public tier: Int = LOWEST_TIER;
    public quality: Int = NONE;
    public count: Int = NONE;
    public usesLeft: Int = NONE;
    public id = NO_ITEM_ID;
    public maker = NO_MAKER;
}

export type ReadonlyItemStack = Readonly<ItemStack>;

export const EMPTY_PLACE: ReadonlyItemStack = {kind: NO_KIND, tier: LOWEST_TIER, quality: NONE, count: NONE, usesLeft: NONE, id: NO_ITEM_ID, maker: NO_MAKER};

export function itemStack(fields: Pick<ReadonlyItemStack, "kind" | "count"> & Partial<ReadonlyItemStack>): ReadonlyItemStack {
    const {kind, count, tier = LOWEST_TIER, quality = NONE, usesLeft = NONE, id = NO_ITEM_ID, maker = NO_MAKER} = fields;
    return Object.freeze(Object.assign(new ItemStack(), {kind, tier, quality, count, usesLeft, id, maker}));
}

export function isEmptyPlace({kind, count}: ReadonlyItemStack): boolean {
    return kind === NO_KIND || count === NONE;
}

export function withCount(stack: ReadonlyItemStack, count: number): ReadonlyItemStack {
    return count === NONE ? EMPTY_PLACE : itemStack({...stack, count});
}

export function isSameItem(a: ReadonlyItemStack, b: ReadonlyItemStack): boolean {
    return a.kind === b.kind && a.tier === b.tier && a.quality === b.quality && a.usesLeft === b.usesLeft && a.id === b.id && a.maker === b.maker;
}
