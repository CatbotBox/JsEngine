import {Component} from "../core/component";
import type {Int} from "../scene/fieldTypeAliases";
import type {ItemKind} from "./itemKinds";
import {EMPTY_PLACE, isEmptyPlace, ItemStack} from "./itemStack";
import type {ReadonlyItemStack} from "./itemStack";

export const NOT_OPEN = "";

const NONE = 0;
const DEFAULT_SIZE = 6;
const NO_LIMIT = 0;

export class ItemPlace {
    public name = "";
    public accepts: string[] = [];
}

export class ItemContainer extends Component {
    public static readonly isPrivate = true;

    public size: Int = DEFAULT_SIZE;
    public accepts: string[] = [];
    public named: ItemPlace[] = [];
    public mostWeight = NO_LIMIT;
    public places: ItemStack[] = [];
    public key = NOT_OPEN;

    public at(place: number): ReadonlyItemStack {
        return this.places[place] ?? EMPTY_PLACE;
    }

    public countOf(kind: string): number {
        return this.places.reduce((sum, stack) => stack.kind === kind ? sum + stack.count : sum, NONE);
    }

    public placeNamed(name: string): number {
        return this.named.findIndex(place => place.name === name);
    }

    public get placeCount(): number {
        return this.named.length > NONE ? this.named.length : this.size;
    }

    public get isEmpty(): boolean {
        return this.places.every(isEmptyPlace);
    }
}

export class WornItems extends ItemContainer {
}

function hasTagOf(accepts: readonly string[], kindOrNone: ItemKind | undefined): boolean {
    return accepts.length === NONE || kindOrNone?.tags.some(tag => accepts.includes(tag)) === true;
}

export function placeAccepts({accepts, named}: ItemContainer, place: number, kindOrNone: ItemKind | undefined): boolean {
    return hasTagOf(accepts, kindOrNone) && (named.length === NONE || hasTagOf(named[place]?.accepts ?? [], kindOrNone));
}

export function containerAccepts(container: ItemContainer, kindOrNone: ItemKind | undefined): boolean {
    if (container.named.length === NONE) return hasTagOf(container.accepts, kindOrNone);
    return container.named.some((_, place) => placeAccepts(container, place, kindOrNone));
}

export function placesWithin(places: readonly ReadonlyItemStack[], size: number): readonly ReadonlyItemStack[] {
    return Object.freeze(Array.from({length: Math.max(size, places.length)}, (_, place) => places[place] ?? EMPTY_PLACE));
}
