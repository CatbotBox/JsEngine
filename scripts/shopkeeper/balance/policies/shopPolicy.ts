import type {CustomerView, ShopView, UpgradeView} from "../shopView";

export const AnswerKind = {
    Accept: "accept",
    Ask: "ask",
    Refuse: "refuse",
} as const;

export type AnswerKind = typeof AnswerKind[keyof typeof AnswerKind];

export interface Answer {
    readonly kind: AnswerKind;
    readonly gold: number;
}

const NO_GOLD = 0;

export const ACCEPT: Answer = {kind: AnswerKind.Accept, gold: NO_GOLD};
export const REFUSE: Answer = {kind: AnswerKind.Refuse, gold: NO_GOLD};

export function askFor(gold: number): Answer {
    return {kind: AnswerKind.Ask, gold};
}

export interface ShopPolicy {
    itemToRestock(view: ShopView): number | undefined;
    restocksForCustomer(view: ShopView, customer: CustomerView): boolean;
    meetCustomer(view: ShopView, customer: CustomerView): void;
    answer(view: ShopView, customer: CustomerView): Answer;
    seeSale(view: ShopView, item: number, priceGold: number): void;
    upgradeToBuy(view: ShopView, offered: readonly UpgradeView[]): number | undefined;
}
