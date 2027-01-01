import {NO_REGULAR} from "./regulars";
import {NO_SPECIAL} from "./specialDays";
import type {CustomerKind, Regular, ShopConfig, ShopPeople, Visit} from "../generated/resources";

interface Visitor {
    readonly name: string;
    readonly look: CustomerKind["look"] | Regular["look"];
}

export function visitorOf(config: ShopConfig, {regulars, specials}: ShopPeople, {kind, regular, special}: Readonly<Pick<Visit, "kind" | "regular" | "special">>): Visitor {
    if (special !== NO_SPECIAL) return {name: specials.days[special].visitor, look: specials.days[special].look};
    return regular === NO_REGULAR ? config.customerKinds[kind] : regulars[regular];
}
