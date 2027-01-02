import {Resource} from "../core/resource";
import type {World} from "../core/world";
import type {SpriteImage} from "../rendering/2d/spriteImage";
import type {Int} from "../scene/fieldTypeAliases";

const ONE = 1;
const NOT_WORN = 0;
const NO_VALUE = 0;
const WEIGHTLESS = 0;
const ITEMS_IN_TEXT = "{items}";
const UNKNOWN = -1;

export class ItemNumber {
    public name = "";
    public value = NO_VALUE;
}

export class ItemKind {
    public id = "";
    public name = "";
    public article = "a";
    public plural = "";
    public picture: SpriteImage | undefined;
    public mostInPlace: Int = ONE;
    public uses: Int = NOT_WORN;
    public weight = WEIGHTLESS;
    public tags: string[] = [];
    public numbers: ItemNumber[] = [];
    public abilities: string[] = [];

    public numberOf(name: string): number | undefined {
        return this.numbers.find(number => number.name === name)?.value;
    }
}

export class ItemTexts {
    public notHere = "That isn't there any more.";
    public notEnough = "You don't have {items}.";
    public fewerThere = "There aren't that many there any more.";
    public noRoom = "There is no room for {items}.";
    public tooHeavy = "{items} would be too heavy.";
    public doesNotFit = "{items} can't go in there.";
    public notAllowed = "You can't use that.";
    public cannotDrop = "You can't drop that here.";
    public tooManyOpen = "You can't look into more at once.";
}

export class ItemKinds extends Resource {
    public kinds: ItemKind[] = [];
    public texts = new ItemTexts();

    public kindOf(id: string): ItemKind | undefined {
        return this.kinds.find(kind => kind.id === id);
    }

    public require(id: string): ItemKind {
        const kind = this.kindOf(id);
        if (kind === undefined) throw new Error(`There is no item kind "${id}" in ItemKinds`);
        return kind;
    }

    public indexOf(id: string): number {
        return this.kinds.findIndex(kind => kind.id === id);
    }
}

export const NO_KIND_INDEX = UNKNOWN;

export function itemKindsOf(world: World): ItemKinds {
    return world.resources.getOrCreate(ItemKinds);
}

export function mostInPlace(kindOrNone: ItemKind | undefined): number {
    return kindOrNone === undefined || kindOrNone.uses > NOT_WORN ? ONE : Math.max(ONE, kindOrNone.mostInPlace);
}

export function itemPhrase(kinds: ItemKinds, id: string, count: number): string {
    const kind = kinds.kindOf(id), name = kind?.name || id;
    if (count === ONE) return kind === undefined || kind.article === "" ? name : `${kind.article} ${name}`;
    return `${count} ${kind?.plural || name}`;
}

export function textWithItems(text: string, phrase: string): string {
    const filled = text.replaceAll(ITEMS_IN_TEXT, phrase);
    return filled.charAt(0).toUpperCase() + filled.slice(ONE);
}
