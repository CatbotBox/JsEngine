import {describe, expect, test} from "../testing/harness";
import {World} from "../core/world";
import {dataAssetDocumentText, newDataAssetDocument} from "../scene/dataAssetDocument";
import {dataAssetsOf, serializeDataAsset} from "../scene/dataAssets";
import type {SceneFieldValues} from "../scene/sceneDocument";
import {engineRegistry} from "../testing/engineRegistry";
import {MemoryPlatform} from "../testing/memoryPlatform";
import {ItemKind, ItemKinds, itemPhrase} from "./itemKinds";

const ASSET_PATH = "assets/items.asset.json";
const REGISTRY = engineRegistry();

function loadedKinds(fields: SceneFieldValues): ItemKinds {
    const text = dataAssetDocumentText(newDataAssetDocument("ItemKinds", fields));
    return dataAssetsOf(new World({platform: new MemoryPlatform({files: {[ASSET_PATH]: text}})}), REGISTRY).load(ASSET_PATH, ItemKinds);
}

describe("item kinds in an asset file", () => {
    test("need only what is special about them, and say what they are", () => {
        const kinds = loadedKinds({kinds: [
            {id: "ore", name: "ore", article: "a lump of", plural: "lumps of ore", mostInPlace: 20},
            {id: "helmet", name: "helmet", plural: "helmets", uses: 200, tags: ["head"], numbers: [{name: "armour", value: 6}], abilities: ["bull rush"]},
        ], texts: {noRoom: "No space for {items}!"}}), [ore, helmet] = kinds.kinds;
        expect([ore instanceof ItemKind, ore.uses, ore.weight, ore.tags, itemPhrase(kinds, "ore", 1), itemPhrase(kinds, "ore", 3)]).toEqual([true, 0, 0, [], "a lump of ore", "3 lumps of ore"]);
        expect([helmet.numberOf("armour"), helmet.numberOf("speed"), helmet.abilities, kinds.texts.noRoom, kinds.texts.notHere]).toEqual([6, undefined, ["bull rush"], "No space for {items}!", "That isn't there any more."]);
    });

    test("are saved as the editor does it and load again the same", () => {
        const text = serializeDataAsset(REGISTRY, loadedKinds({kinds: [{id: "pick", name: "pick", uses: 50, weight: 2.5, numbers: [{name: "power", value: 3}]}]}));
        expect(serializeDataAsset(REGISTRY, loadedKinds(JSON.parse(text).fields))).toBe(text);
    });
});
