import {PEOPLE_FILE} from "./configFile";
import {ShopStance} from "../generated/resources";
import type {Manner, ShopPeople, Visit} from "../generated/resources";

export const PLAIN_MANNER = "plain";
export const SHIFTY_MANNER = "bluffing";
export const NO_MANNER = -1;

const USUAL_FACTOR = 1;

export function mannerNamed(people: ShopPeople, name: string): number {
    return people.manners.findIndex(manner => manner.name === name);
}

export function requireMannerNamed(people: ShopPeople, name: string, owner: string): number {
    const manner = mannerNamed(people, name);
    if (manner === NO_MANNER) throw new Error(`${PEOPLE_FILE}: ${owner} names the manner "${name}", which is not in manners`);
    return manner;
}

export function priceMannerOf(people: ShopPeople, visit: Readonly<Visit>): Manner {
    return people.manners[visit.manner];
}

export function temperMannerOf(people: ShopPeople, visit: Readonly<Visit>): Manner {
    return people.manners[visit.temper === NO_MANNER ? visit.manner : visit.temper];
}

export function stanceOf(people: ShopPeople, visit: Readonly<Visit>): ShopStance {
    return temperMannerOf(people, visit)?.stance ?? ShopStance.Rest;
}

export function leaningOf(people: ShopPeople, kind: string, manner: string): number {
    return people.leanings.find(leaning => leaning.kind === kind && leaning.manner === manner)?.factor ?? USUAL_FACTOR;
}
