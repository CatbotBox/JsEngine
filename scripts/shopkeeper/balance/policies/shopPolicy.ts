import type {LotPlan} from "./fairLots";
import type {CustomerView, ShopView, UpgradeView} from "../shopView";

export const AnswerKind = {
    Accept: "accept",
    Ask: "ask",
    Refuse: "refuse",
    Look: "look",
    Suggest: "suggest",
} as const;

export type AnswerKind = typeof AnswerKind[keyof typeof AnswerKind];

export interface Answer {
    readonly kind: AnswerKind;
    readonly gold: number;
    readonly item: number;
}

const NO_GOLD = 0;
const NO_ITEM = -1;

export const ACCEPT: Answer = {kind: AnswerKind.Accept, gold: NO_GOLD, item: NO_ITEM};
export const REFUSE: Answer = {kind: AnswerKind.Refuse, gold: NO_GOLD, item: NO_ITEM};
export const LOOK: Answer = {kind: AnswerKind.Look, gold: NO_GOLD, item: NO_ITEM};

export function askFor(gold: number): Answer {
    return {kind: AnswerKind.Ask, gold, item: NO_ITEM};
}

export function suggest(item: number): Answer {
    return {kind: AnswerKind.Suggest, gold: NO_GOLD, item};
}

export interface ShopPolicy {
    itemToRestock(view: ShopView): number | undefined;
    restocksForCustomer(view: ShopView, customer: CustomerView): boolean;
    meetCustomer(view: ShopView, customer: CustomerView): void;
    answer(view: ShopView, customer: CustomerView): Answer;
    seeSale(view: ShopView, customer: CustomerView, priceGold: number): void;
    lotToSend(view: ShopView, onlyItemOrNullForAny: number | null): LotPlan | undefined;
    upgradeForFair(view: ShopView, offered: readonly UpgradeView[]): number | undefined;
    upgradeToBuy(view: ShopView, offered: readonly UpgradeView[]): number | undefined;
}
