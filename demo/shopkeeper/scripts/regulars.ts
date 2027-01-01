import {PEOPLE_FILE} from "./configFile";
import {listPriceOf, requireItemNamed, stockOf} from "./goods";
import {requireMannerNamed} from "./manners";
import {shelfCapacityOf} from "./shopUpgrades";
import {RegularNotes} from "../generated/resources";
import type {GoodsCount, Regular, ShopConfig, ShopPeople, ShopState} from "../generated/resources";

export const NO_REGULAR = -1;

export const DealFeeling = {
    Fair: "fair",
    Fine: "fine",
    Dear: "dear",
} as const;

export type DealFeeling = typeof DealFeeling[keyof typeof DealFeeling];

export const TrustChange = {
    None: "none",
    Up: "up",
    Down: "down",
    Full: "full",
} as const;

export type TrustChange = typeof TrustChange[keyof typeof TrustChange];

const NONE = 0;
const ONE = 1;
const LOW_TRUST = 1;
const TRUST_HELD = "★";
const TRUST_OPEN = "☆";

export function freshRegularNotes(people: ShopPeople): RegularNotes[] {
    return people.regulars.map(() => Object.assign(new RegularNotes(), {trust: people.trust.start}));
}

export function trustStars(people: ShopPeople, trust: number): string {
    return TRUST_HELD.repeat(trust) + TRUST_OPEN.repeat(Math.max(NONE, people.trust.most - trust));
}

export function canVisit(people: ShopPeople, state: ShopState, regular: number): boolean {
    const {fromDay} = people.regulars[regular], notes = state.regulars[regular];
    if (state.day < fromDay || state.day < notes.awayUntilDay) return false;
    return !notes.met || state.day - notes.lastDay >= people.trust.daysBetweenVisits;
}

export function dealFeeling(config: ShopConfig, {fairFraction, dearFraction}: Regular, goods: readonly GoodsCount[], priceGold: number): DealFeeling {
    const listGold = listPriceOf(config, goods);
    if (priceGold <= Math.ceil(listGold * fairFraction)) return DealFeeling.Fair;
    return priceGold > Math.ceil(listGold * dearFraction) ? DealFeeling.Dear : DealFeeling.Fine;
}

function withNotes(state: ShopState, regular: number, changes: Partial<RegularNotes>): void {
    state.regulars = state.regulars.map((notes, index) => index === regular ? Object.assign(new RegularNotes(), notes, changes) : notes);
}

export function meetRegular(state: ShopState, regular: number): void {
    if (regular !== NO_REGULAR) withNotes(state, regular, {met: true, lastDay: state.day});
}

export function raiseTrust(people: ShopPeople, state: ShopState, regular: number): TrustChange {
    if (regular === NO_REGULAR) return TrustChange.None;
    const {trust} = state.regulars[regular], most = people.trust.most;
    if (trust >= most) return TrustChange.None;
    withNotes(state, regular, {trust: trust + ONE});
    return trust + ONE === most ? TrustChange.Full : TrustChange.Up;
}

export function lowerTrust(people: ShopPeople, state: ShopState, regular: number): TrustChange {
    if (regular === NO_REGULAR) return TrustChange.None;
    const trust = Math.max(NONE, state.regulars[regular].trust - ONE);
    withNotes(state, regular, {trust, awayUntilDay: trust <= LOW_TRUST ? state.day + people.trust.awayDays : state.regulars[regular].awayUntilDay});
    return TrustChange.Down;
}

export function raiseEveryTrust(people: ShopPeople, state: ShopState): void {
    state.regulars = state.regulars.map(notes => !notes.met ? notes : Object.assign(new RegularNotes(), notes, {trust: Math.min(people.trust.most, notes.trust + ONE), awayUntilDay: NONE}));
}

export function takeGift(config: ShopConfig, people: ShopPeople, state: ShopState, regular: number): GoodsCount | undefined {
    const {gift, name} = people.regulars[regular];
    if (state.regulars[regular].gifted) return undefined;
    const item = requireItemNamed(config, gift.item, `${PEOPLE_FILE}: the gift of ${name}`);
    const count = Math.min(gift.count, shelfCapacityOf(config, state) - stockOf(state, item));
    if (count <= NONE) return undefined;
    withNotes(state, regular, {gifted: true});
    state.stock = state.stock.map((held, index) => index === item ? held + count : held);
    return {item, count};
}

export function requireValidRegulars(config: ShopConfig, people: ShopPeople): void {
    const {visitWeights, priceFactors, most} = people.trust;
    if (visitWeights.length !== most + ONE || priceFactors.length !== most + ONE) throw new Error(`${PEOPLE_FILE}: trust.visitWeights and trust.priceFactors need ${most + ONE} entries, one for each amount of trust`);
    for (const {name, kind, likes, manners, gift} of people.regulars) {
        const owner = `${PEOPLE_FILE}: the regular ${name}`;
        if (!config.customerKinds.some(each => each.name === kind)) throw new Error(`${owner} is a "${kind}", which is not in customerKinds`);
        for (const item of [...likes, gift.item]) requireItemNamed(config, item, owner);
        for (const {manner} of manners) requireMannerNamed(people, manner, `the regular ${name}`);
    }
}
