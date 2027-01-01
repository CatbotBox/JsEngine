import type {Random} from "@jsengine/engine/math";
import {PEOPLE_FILE} from "./configFile";
import {goodsCountOf, stockOf} from "./goods";
import {countIn, pickedOf} from "./picking";
import {unlockedItemsOf} from "./shopUpgrades";
import {dayOutsideFair} from "./townFair";
import {SpecialKind, VisitForm} from "../generated/resources";
import type {GoodsCount, ShopConfig, ShopPeople, ShopState, SpecialDay, Visit} from "../generated/resources";

export const NO_SPECIAL = -1;

const NONE = 0;
const NEXT_DAY = 1;

export function specialKindOf(people: ShopPeople, special: number): SpecialKind | undefined {
    return people.specials.days[special]?.kind;
}

function specialOfKind(people: ShopPeople, kind: SpecialKind): number {
    return people.specials.days.findIndex(day => day.kind === kind);
}

export function specialOn(people: ShopPeople, {special}: ShopState, day: number): number {
    if (day === special.nextDay) return special.next;
    return day === special.inspectorBackDay ? specialOfKind(people, SpecialKind.Inspector) : NO_SPECIAL;
}

export function specialToday(people: ShopPeople, {special}: ShopState): SpecialDay | undefined {
    return people.specials.days[special.today];
}

export function specialTomorrow(people: ShopPeople, state: ShopState): SpecialDay | undefined {
    return people.specials.days[specialOn(people, state, state.day + NEXT_DAY)];
}

export function planSpecialDay(people: ShopPeople, state: ShopState, day: number, random: Random): void {
    const {specials} = people, all = specials.days.map((_, special) => special), unseen = all.filter(special => !state.special.seen.includes(special));
    const seen = unseen.length === NONE ? [] : state.special.seen, next = pickedOf(unseen.length === NONE ? all : unseen, random);
    state.special = {...state.special, next, nextDay: dayOutsideFair(people, day), seen: [...seen, next]};
}

export function startSpecialDay(people: ShopPeople, state: ShopState, random: Random): void {
    const today = specialOn(people, state, state.day), planned = state.day === state.special.nextDay;
    state.special = {...state.special, today, rivalFraction: NONE, rivalCustomers: NONE};
    if (planned) planSpecialDay(people, state, state.day + countIn(people.specials.gapDays, random), random);
}

export function isSpecialVisitorDue(people: ShopPeople, state: ShopState): boolean {
    return specialToday(people, state)?.comesAfter === state.customersServed;
}

export function isInspectorBack({day, special}: ShopState): boolean {
    return day === special.inspectorBackDay;
}

export function goodsMissedByInspector(config: ShopConfig, {specials}: ShopPeople, state: ShopState): GoodsCount[] {
    const {unitsAtFirst, unitsLater} = specials.inspector, units = isInspectorBack(state) ? unitsLater : unitsAtFirst;
    return unlockedItemsOf(config, state).filter(item => stockOf(state, item) < units).map(item => goodsCountOf(item, units - stockOf(state, item)));
}

export function isInspection(people: ShopPeople, visit: Readonly<Visit>): boolean {
    return visit.form === VisitForm.Special && specialKindOf(people, visit.special) === SpecialKind.Inspector;
}

export function requireValidSpecialDays({specials}: ShopPeople): void {
    for (const kind of Object.values(SpecialKind)) {
        if (specials.days.filter(day => day.kind === kind).length !== NEXT_DAY) throw new Error(`${PEOPLE_FILE}: specials.days needs the kind "${kind}" exactly once`);
    }
    if (specials.gapDays.fewest <= specials.inspector.backInDays) throw new Error(`${PEOPLE_FILE}: specials.gapDays must be longer than inspector.backInDays`);
}
