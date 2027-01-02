import {ItemKind, ItemKinds} from "../items/itemKinds";

function kind(fields: Partial<ItemKind>): ItemKind {
    return Object.assign(new ItemKind(), fields);
}

export function itemKindsForTests(): ItemKinds {
    return Object.assign(new ItemKinds(), {kinds: [
        kind({id: "scrap", name: "scrap", article: "a piece of", plural: "pieces of scrap", mostInPlace: 20, tags: ["goods"]}),
        kind({id: "pipe", name: "pipe", plural: "pipes", mostInPlace: 5, tags: ["goods"]}),
        kind({id: "pick", name: "pick", plural: "picks", uses: 3, tags: ["tool"]}),
        kind({id: "helmet", name: "helmet", plural: "helmets", tags: ["head"], uses: 9, weight: 2.5, numbers: [{name: "armour", value: 6}], abilities: ["bull rush"]}),
        kind({id: "ore", name: "ore", article: "a lump of", plural: "lumps of ore", mostInPlace: 50, weight: 0.1, tags: ["goods"]}),
        kind({id: "gem", name: "gem", plural: "gems", tags: ["goods"]}),
    ]});
}
