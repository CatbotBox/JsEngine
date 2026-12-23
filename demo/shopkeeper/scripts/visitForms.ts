import {VisitForm} from "../generated/config";
import type {Visit} from "../generated/config";

const NO_GOODS = 0;

export function awaitsAdvice(visit: Readonly<Visit>): boolean {
    return visit.form === VisitForm.Advice && visit.goods.length === NO_GOODS;
}

export function sellsGoods(visit: Readonly<Visit>): boolean {
    return visit.form !== VisitForm.Seller && visit.form !== VisitForm.Order && !awaitsAdvice(visit);
}

export function canHaggle(visit: Readonly<Visit>): boolean {
    return visit.form !== VisitForm.Collect && !awaitsAdvice(visit);
}

export function canLook(visit: Readonly<Visit>): boolean {
    return visit.form === VisitForm.Seller && !visit.looked;
}
