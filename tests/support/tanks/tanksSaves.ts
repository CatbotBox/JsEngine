import type {World} from "../../../src/engine/core";
import {MemorySaveDataStore, SaveData, saveDocumentText} from "../../../src/engine/saveData";
import {TIPS_DOCUMENT} from "../../../demo/tanks/scripts/progress/saveDocuments";

export function tipsSeenStore(): MemorySaveDataStore {
    return new MemorySaveDataStore([[TIPS_DOCUMENT.key, saveDocumentText(TIPS_DOCUMENT.version, {seen: true})]]);
}

export async function insertSaveData(world: World, store: MemorySaveDataStore = tipsSeenStore()): Promise<SaveData> {
    return world.resources.insert(await SaveData.open(store));
}
