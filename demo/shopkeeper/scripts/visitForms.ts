import {VisitForm} from "../generated/resources";
import type {Visit} from "../generated/resources";

const NO_GOODS = 0;

export function awaitsAdvice(visit: Readonly<Visit>): boolean {
    return visit.form === VisitForm.Advice && visit.goods.length === NO_GOODS;
}

export function sellsGoods({form, goods}: Readonly<Visit>): boolean {
    return form !== VisitForm.Seller && form !== VisitForm.Order && form !== VisitForm.Special && goods.length !== NO_GOODS;
}

export function wantsGoods(visit: Readonly<Visit>): boolean {
    return visit.form === VisitForm.Special || sellsGoods(visit);
}

export function canHaggle(visit: Readonly<Visit>): boolean {
    return visit.form !== VisitForm.Collect && visit.form !== VisitForm.Special && !awaitsAdvice(visit);
}

export function showsPatience({form}: Readonly<Visit>): boolean {
    return form !== VisitForm.Collect && form !== VisitForm.Special;
}

export function canLook(visit: Readonly<Visit>): boolean {
    return visit.form === VisitForm.Seller && !visit.looked;
}
